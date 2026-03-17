import type { Page } from 'puppeteer-core'
import type { ScrapedProduct, StoreStrategy } from './types'

export class FlipkartStrategy implements StoreStrategy {
  storeId = 'flipkart' as const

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

      // Price extraction with Flipkart-specific selectors
      let priceText: string | null = null
      const priceSelectors = [
        '._30jeq3._16Jk6d',
        '._30jeq3',
        '.CEmiEU div._30jeq3',
        '._25b18c ._30jeq3',
        '.Nx9bqj',
      ]
      for (const selector of priceSelectors) {
        const text = getText(selector)
        if (text && /[\d₹]/.test(text)) {
          priceText = text
          break
        }
      }

      // Name
      const name =
        getText('.B_NuCI') ||
        getText('.VU-ZEz') ||
        getText('h1 span') ||
        getMeta('og:title') ||
        null

      // Image
      const image =
        (document.querySelector('._396cs4') as HTMLImageElement)?.src ||
        (document.querySelector('._2r_T1I') as HTMLImageElement)?.src ||
        getMeta('og:image') ||
        null

      // Parse price
      let price: number | null = null
      if (priceText) {
        const cleaned = priceText.replace(/[₹$€£¥,\s]/g, '')
        const match = cleaned.match(/[\d.]+/)
        price = match ? parseFloat(match[0]) : null
        if (price !== null && isNaN(price)) price = null
      }

      return { name, price, currency: 'INR', imageUrl: image }
    })
  }
}
