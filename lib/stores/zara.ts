import type { Page } from 'puppeteer-core'
import type { ScrapedProduct, StoreStrategy } from './types'

/** Infer currency from Zara URL locale segment */
function currencyFromUrl(url: string): string {
  try {
    const path = new URL(url).pathname.toLowerCase()
    if (path.includes('/in/')) return 'INR'
    if (path.includes('/us/')) return 'USD'
    if (path.includes('/uk/')) return 'GBP'
    if (path.includes('/de/') || path.includes('/fr/') || path.includes('/es/') || path.includes('/it/')) return 'EUR'
    if (path.includes('/jp/')) return 'JPY'
  } catch { /* ignore */ }
  return 'EUR'
}

export class ZaraStrategy implements StoreStrategy {
  storeId = 'zara' as const

  getHeaders(): Record<string, string> {
    return { 'Accept-Language': 'en-US,en;q=0.9' }
  }

  async waitAfterNav(page: Page): Promise<void> {
    // Zara is a heavy SPA — wait for price element to render
    try {
      await page.waitForSelector(
        '[data-qa-qualifier="product-price"], .price__amount, .product-detail-info__price, .money-amount__main',
        { timeout: 10000 }
      )
    } catch {
      // If selector not found, wait a bit more and try extraction anyway
    }
    // Random delay to reduce bot detection
    const delay = 2000 + Math.random() * 3000
    await new Promise((resolve) => setTimeout(resolve, delay))

    // Try to dismiss cookie consent
    try {
      const cookieBtn = await page.$('#onetrust-accept-btn-handler, [data-qa-action="accept-cookies"]')
      if (cookieBtn) await cookieBtn.click()
    } catch { /* ignore */ }
  }

  async extract(page: Page): Promise<ScrapedProduct> {
    const url = page.url()
    const fallbackCurrency = currencyFromUrl(url)

    const result = await page.evaluate((fallbackCurr: string) => {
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

      // Price extraction
      let priceText: string | null = null
      const priceSelectors = [
        '[data-qa-qualifier="product-price"]',
        '.price__amount',
        '.money-amount__main',
        '.product-detail-info__price .money-amount',
        '.price-current__amount',
      ]
      for (const sel of priceSelectors) {
        const text = getText(sel)
        if (text && /\d/.test(text)) {
          priceText = text
          break
        }
      }

      // Try JSON-LD
      let currency = fallbackCurr
      if (!priceText) {
        const scripts = document.querySelectorAll('script[type="application/ld+json"]')
        for (const script of scripts) {
          try {
            const data = JSON.parse(script.textContent || '')
            const items = Array.isArray(data) ? data : [data]
            for (const item of items) {
              const product = item['@type'] === 'Product' ? item : item['@graph']?.find((i: { '@type': string }) => i['@type'] === 'Product')
              if (product?.offers) {
                const offer = Array.isArray(product.offers) ? product.offers[0] : product.offers
                if (offer.price) {
                  priceText = offer.price.toString()
                  currency = offer.priceCurrency || currency
                }
              }
            }
          } catch { /* ignore */ }
        }
      }

      // Name
      const name =
        getText('h1') ||
        getMeta('og:title') ||
        null

      // Image
      const image =
        getMeta('og:image') ||
        (document.querySelector('.media-image__image img, .product-detail-image img') as HTMLImageElement)?.src ||
        null

      // Parse price
      let price: number | null = null
      if (priceText) {
        const cleaned = priceText.replace(/[₹$€£¥,\s]/g, '')
        const match = cleaned.match(/[\d.]+/)
        price = match ? parseFloat(match[0]) : null
        if (price !== null && isNaN(price)) price = null
      }

      return { name, price, currency, imageUrl: image }
    }, fallbackCurrency)

    return result
  }
}
