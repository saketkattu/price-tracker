import type { Page } from 'puppeteer-core'
import type { ScrapedProduct, StoreStrategy } from './types'

export class HMStrategy implements StoreStrategy {
  storeId = 'hm' as const

  async waitAfterNav(page: Page): Promise<void> {
    // H&M is an SPA — wait for price or JSON-LD to load
    try {
      await page.waitForSelector(
        'script[type="application/ld+json"], .ProductPrice-module--productPrice, [data-testid="product-price"]',
        { timeout: 10000 }
      )
    } catch { /* fallback to timed wait */ }
    const delay = 2000 + Math.random() * 2000
    await new Promise((resolve) => setTimeout(resolve, delay))
  }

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

      // Primary: JSON-LD structured data (most reliable for H&M)
      let name: string | null = null
      let priceText: string | null = null
      let currency = 'INR'
      let image: string | null = null

      const scripts = document.querySelectorAll('script[type="application/ld+json"]')
      for (const script of scripts) {
        try {
          const data = JSON.parse(script.textContent || '')
          const items = Array.isArray(data) ? data : [data]
          for (const item of items) {
            const product = item['@type'] === 'Product' ? item : item['@graph']?.find((i: { '@type': string }) => i['@type'] === 'Product')
            if (product) {
              name = name || product.name
              image = image || product.image?.url || product.image?.[0] || product.image
              if (product.offers) {
                const offer = Array.isArray(product.offers) ? product.offers[0] : product.offers
                priceText = priceText || offer.price?.toString() || offer.lowPrice?.toString()
                currency = offer.priceCurrency || currency
              }
            }
          }
        } catch { /* ignore */ }
      }

      // Fallback: DOM selectors
      if (!priceText) {
        const domSelectors = [
          '[data-testid="product-price"]',
          '.ProductPrice-module--productPrice',
          '.product-item-price',
          '.price-value',
        ]
        for (const sel of domSelectors) {
          const text = getText(sel)
          if (text && /\d/.test(text)) {
            priceText = text
            break
          }
        }
      }

      name = name || getText('h1') || getMeta('og:title')
      image = image || getMeta('og:image')

      // Parse price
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
}
