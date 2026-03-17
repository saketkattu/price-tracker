import type { Page } from 'puppeteer-core'
import type { ScrapedProduct, StoreStrategy } from './types'

/** Heuristic currency detection from URL TLD */
function currencyFromTld(url: string): string {
  try {
    const hostname = new URL(url).hostname.toLowerCase()
    if (hostname.endsWith('.in')) return 'INR'
    if (hostname.endsWith('.co.uk')) return 'GBP'
    if (hostname.endsWith('.de') || hostname.endsWith('.fr') || hostname.endsWith('.eu') || hostname.endsWith('.es') || hostname.endsWith('.it')) return 'EUR'
    if (hostname.endsWith('.jp')) return 'JPY'
  } catch { /* ignore */ }
  return 'INR' // Default for backward compatibility
}

/** Detect currency from price string */
function currencyFromSymbol(text: string): string | null {
  if (text.includes('₹')) return 'INR'
  if (text.includes('$')) return 'USD'
  if (text.includes('€')) return 'EUR'
  if (text.includes('£')) return 'GBP'
  if (text.includes('¥')) return 'JPY'
  return null
}

export class GenericStrategy implements StoreStrategy {
  storeId = 'generic' as const

  async extract(page: Page): Promise<ScrapedProduct> {
    const pageUrl = page.url()
    const tldCurrency = currencyFromTld(pageUrl)

    return page.evaluate((fallbackCurrency: string) => {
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

      // Strategy 1: OG tags
      let name = getMeta('og:title')
      let priceText = getMeta('og:price:amount') || getMeta('product:price:amount')
      let image = getMeta('og:image')
      let currency = getMeta('og:price:currency') || getMeta('product:price:currency') || ''

      // Strategy 2: JSON-LD
      const scripts = document.querySelectorAll('script[type="application/ld+json"]')
      for (const script of scripts) {
        try {
          const data = JSON.parse(script.textContent || '')
          const items = Array.isArray(data) ? data : [data]
          for (const item of items) {
            const product = item['@type'] === 'Product' ? item :
              item['@graph']?.find((i: { '@type': string }) => i['@type'] === 'Product')
            if (product) {
              name = name || product.name
              image = image || product.image?.url || product.image?.[0] || product.image
              if (product.offers) {
                const offer = Array.isArray(product.offers) ? product.offers[0] : product.offers
                priceText = priceText || offer.price?.toString() || offer.lowPrice?.toString()
                currency = currency || offer.priceCurrency || ''
              }
            }
          }
        } catch { /* ignore */ }
      }

      // Strategy 3: Generic DOM selectors
      if (!priceText) {
        const selectors = [
          '[data-price]',
          '.price',
          '.product-price',
          '.current-price',
          '.sale-price',
          '[itemprop="price"]',
        ]
        for (const sel of selectors) {
          const el = document.querySelector(sel)
          if (el) {
            const text = el.getAttribute('data-price') || el.getAttribute('content') || el.textContent
            if (text && /[\d₹$€£¥]/.test(text)) {
              priceText = text
              break
            }
          }
        }
      }

      // Strategy 4: Last resort scan
      if (!priceText) {
        const allElements = document.querySelectorAll('*')
        for (const el of allElements) {
          if (el.children.length === 0) {
            const text = el.textContent?.trim()
            if (text && /^[₹$€£¥]?\s*[\d,]+\.?\d*$/.test(text) && text.length < 15) {
              priceText = text
              break
            }
          }
        }
      }

      // Name fallbacks
      name = name || getText('h1') || getText('#productTitle') || getText('.product-title') || document.title

      // Image fallbacks
      if (!image) {
        const imgSelectors = ['#landingImage', '.product-image img', '[data-old-hires]', '.imgTagWrapper img']
        for (const sel of imgSelectors) {
          const img = document.querySelector(sel) as HTMLImageElement
          if (img) {
            image = img.getAttribute('data-old-hires') || img.src
            break
          }
        }
      }

      // Detect currency from price text if not already known
      if (!currency && priceText) {
        if (priceText.includes('₹')) currency = 'INR'
        else if (priceText.includes('$')) currency = 'USD'
        else if (priceText.includes('€')) currency = 'EUR'
        else if (priceText.includes('£')) currency = 'GBP'
        else if (priceText.includes('¥')) currency = 'JPY'
      }

      // Parse price
      let price: number | null = null
      if (priceText) {
        const cleaned = priceText.replace(/[₹$€£¥,\s]/g, '')
        const match = cleaned.match(/[\d.]+/)
        price = match ? parseFloat(match[0]) : null
        if (price !== null && isNaN(price)) price = null
      }

      return {
        name,
        price,
        currency: currency || fallbackCurrency,
        imageUrl: image,
      }
    }, tldCurrency)
  }
}
