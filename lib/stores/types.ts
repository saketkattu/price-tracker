import type { Page } from 'puppeteer-core'

export type StoreType =
  | 'amazon_in'
  | 'flipkart'
  | 'zara'
  | 'hm'
  | 'uniqlo'
  | 'shopify'
  | 'generic'

export interface ScrapedProduct {
  name: string | null
  price: number | null
  currency: string // ISO 4217
  imageUrl: string | null
}

export interface StoreStrategy {
  /** Unique store identifier */
  storeId: StoreType
  /** Extract product data from a Puppeteer page that has already navigated */
  extract(page: Page): Promise<ScrapedProduct>
  /** Optional: custom fetch logic that skips Puppeteer entirely (e.g. Shopify JSON API) */
  fetch?(url: string): Promise<ScrapedProduct>
  /** Optional: custom wait logic after navigation */
  waitAfterNav?(page: Page): Promise<void>
  /** Optional: store-specific HTTP headers */
  getHeaders?(): Record<string, string>
}
