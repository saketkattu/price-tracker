import type { Page } from 'puppeteer-core'
import type { ScrapedProduct, StoreStrategy } from './types'

export class AmazonInStrategy implements StoreStrategy {
  storeId = 'amazon_in' as const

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

      // Price extraction with Amazon-specific selectors
      let priceText: string | null = null
      const priceSelectors = [
        '.a-price .a-offscreen',
        '#priceblock_ourprice',
        '#priceblock_dealprice',
        '#corePrice_feature_div .a-offscreen',
        '.priceToPay .a-offscreen',
        '#apex_offerDisplay_desktop .a-offscreen',
        '.a-price-whole',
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
        getText('#productTitle') ||
        getMeta('og:title') ||
        getText('h1') ||
        null

      // Image
      const image =
        (document.querySelector('#landingImage') as HTMLImageElement)?.src ||
        (document.querySelector('#landingImage') as HTMLImageElement)?.getAttribute('data-old-hires') ||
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
