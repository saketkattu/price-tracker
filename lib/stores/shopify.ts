import type { Page } from 'puppeteer-core'
import type { ScrapedProduct, StoreStrategy } from './types'

// Cache store currency per domain
const currencyCache = new Map<string, string>()

export class ShopifyStrategy implements StoreStrategy {
  storeId = 'shopify' as const

  /**
   * Shopify stores expose /products/[handle].json — no Puppeteer needed.
   */
  async fetch(url: string): Promise<ScrapedProduct> {
    const parsed = new URL(url)
    const handle = this.extractHandle(parsed.pathname)

    if (!handle) {
      throw new Error('Could not extract product handle from Shopify URL')
    }

    const jsonUrl = `${parsed.origin}/products/${handle}.json`
    const res = await fetch(jsonUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept': 'application/json',
      },
      signal: AbortSignal.timeout(10000),
    })

    if (!res.ok) {
      throw new Error(`Shopify JSON API returned ${res.status}`)
    }

    const data = await res.json()
    const product = data.product

    if (!product) {
      throw new Error('No product data in Shopify JSON response')
    }

    const variant = product.variants?.[0]
    const price = variant?.price ? parseFloat(variant.price) : null
    const currency = await this.getCurrency(parsed.origin)

    return {
      name: product.title || null,
      price: price && !isNaN(price) ? price : null,
      currency,
      imageUrl: product.image?.src || product.images?.[0]?.src || null,
    }
  }

  /**
   * Fallback: DOM extraction if JSON API is blocked.
   */
  async extract(page: Page): Promise<ScrapedProduct> {
    return page.evaluate(() => {
      const getText = (selector: string): string | null => {
        const el = document.querySelector(selector)
        return el?.textContent?.trim() || null
      }

      const getMeta = (property: string): string | null => {
        const meta =
          document.querySelector(`meta[property="${property}"]`) ||
          document.querySelector(`meta[name="${property}"]`)
        return meta?.getAttribute('content') || null
      }

      // OG tags
      let priceText = getMeta('og:price:amount') || getMeta('product:price:amount')
      const currency = getMeta('og:price:currency') || getMeta('product:price:currency') || 'USD'
      const name = getMeta('og:title') || getText('h1')
      const image = getMeta('og:image')

      // JSON-LD fallback
      if (!priceText) {
        const scripts = document.querySelectorAll('script[type="application/ld+json"]')
        for (const script of scripts) {
          try {
            const data = JSON.parse(script.textContent || '')
            const items = Array.isArray(data) ? data : [data]
            for (const item of items) {
              const product = item['@type'] === 'Product' ? item : null
              if (product?.offers) {
                const offer = Array.isArray(product.offers) ? product.offers[0] : product.offers
                priceText = priceText || offer.price?.toString()
              }
            }
          } catch { /* ignore */ }
        }
      }

      let price: number | null = null
      if (priceText) {
        const cleaned = priceText.replace(/[₹$€£¥,\s]/g, '')
        const match = cleaned.match(/[\d.]+/)
        price = match ? parseFloat(match[0]) : null
        if (price !== null && isNaN(price)) price = null
      }

      return { name, price, currency, imageUrl: image }
    })
  }

  private extractHandle(pathname: string): string | null {
    const parts = pathname.split('/').filter(Boolean)
    const idx = parts.indexOf('products')
    if (idx !== -1 && parts[idx + 1]) {
      // Remove query-like suffixes
      return parts[idx + 1].split('?')[0]
    }
    return null
  }

  private async getCurrency(origin: string): Promise<string> {
    const cached = currencyCache.get(origin)
    if (cached) return cached

    try {
      const res = await fetch(`${origin}/meta.json`, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; PriceTracker/1.0)' },
        signal: AbortSignal.timeout(5000),
      })
      if (res.ok) {
        const meta = await res.json()
        if (meta.currency) {
          currencyCache.set(origin, meta.currency)
          return meta.currency
        }
      }
    } catch { /* ignore */ }

    currencyCache.set(origin, 'USD')
    return 'USD'
  }
}
