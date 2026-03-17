import puppeteer from 'puppeteer-core'
import chromium from '@sparticuz/chromium'
import { getStrategy, detectStore } from './stores'
import type { StoreType, ScrapedProduct } from './stores'

export interface ScrapedData {
  name: string
  price: number
  currency: string
  imageUrl: string | null
  store: StoreType
}

// Rotate user agents to reduce bot detection
const USER_AGENTS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0',
]

function randomUserAgent(): string {
  return USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)]
}

/**
 * Clean and parse price string to number
 * Handles formats like: ₹1,299.00, $99.99, 1,234, etc.
 */
export function parsePrice(priceStr: string): number | null {
  if (!priceStr) return null

  const cleaned = priceStr
    .replace(/[₹$€£¥]/g, '')
    .replace(/,/g, '')
    .replace(/\s/g, '')
    .trim()

  const match = cleaned.match(/[\d.]+/)
  if (!match) return null

  const parsed = parseFloat(match[0])
  return isNaN(parsed) ? null : parsed
}

/**
 * Launch a Puppeteer browser configured for the current environment.
 */
async function launchBrowser() {
  const isLocal = process.env.NODE_ENV === 'development'

  if (isLocal) {
    return puppeteer.launch({
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-blink-features=AutomationControlled',
        '--disable-infobars',
        '--window-size=1920,1080',
      ],
      executablePath:
        process.platform === 'win32'
          ? 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'
          : process.platform === 'darwin'
            ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
            : '/usr/bin/google-chrome',
    })
  }

  return puppeteer.launch({
    args: [...chromium.args, '--disable-blink-features=AutomationControlled'],
    defaultViewport: { width: 1920, height: 1080 },
    executablePath: await chromium.executablePath(),
    headless: true,
  })
}

/**
 * Scrape product data from a URL using the strategy pattern.
 * Detects the store type and delegates to the appropriate scraper.
 */
export async function scrapeProductData(url: string, storeHint?: StoreType): Promise<ScrapedData> {
  const store = storeHint || await detectStore(url)
  const strategy = getStrategy(store)

  // If the strategy supports direct fetch (no browser), use it
  if (strategy.fetch) {
    try {
      const result = await strategy.fetch(url)
      if (result.price === null) {
        throw new Error('fetch strategy returned null price, falling back to browser')
      }
      return {
        name: result.name || 'Unknown Product',
        price: result.price,
        currency: result.currency,
        imageUrl: result.imageUrl,
        store,
      }
    } catch {
      // Fall through to browser-based extraction
    }
  }

  // Browser-based extraction
  let browser = null
  try {
    browser = await launchBrowser()
    const page = await browser.newPage()

    await page.setViewport({ width: 1920, height: 1080 })
    await page.setUserAgent(randomUserAgent())

    const headers: Record<string, string> = {
      'Accept-Language': 'en-US,en;q=0.9',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
      ...(strategy.getHeaders?.() || {}),
    }
    await page.setExtraHTTPHeaders(headers)

    // Block unnecessary resources to speed up loading and reduce detection
    await page.setRequestInterception(true)
    page.on('request', (req) => {
      const type = req.resourceType()
      if (['image', 'font', 'media', 'stylesheet'].includes(type)) {
        req.abort()
      } else {
        req.continue()
      }
    })

    await page.goto(url, {
      waitUntil: 'networkidle2',
      timeout: 45000,
    })

    // Custom wait logic per store, or default random delay
    if (strategy.waitAfterNav) {
      await strategy.waitAfterNav(page)
    } else {
      const delay = 2000 + Math.random() * 3000
      await new Promise((resolve) => setTimeout(resolve, delay))
    }

    const result = await strategy.extract(page)

    if (result.price === null) {
      throw new Error('Could not extract price from the page')
    }

    return {
      name: result.name || 'Unknown Product',
      price: result.price,
      currency: result.currency,
      imageUrl: result.imageUrl,
      store,
    }
  } finally {
    if (browser) {
      await browser.close()
    }
  }
}

/**
 * Scrape multiple URLs that need a browser, reusing a single browser instance.
 * Returns results in the same order as input.
 */
export async function scrapeBatch(
  items: { url: string; store: StoreType }[]
): Promise<(ScrapedData | Error)[]> {
  if (items.length === 0) return []

  let browser = null
  const results: (ScrapedData | Error)[] = []

  try {
    browser = await launchBrowser()

    for (const { url, store } of items) {
      try {
        const strategy = getStrategy(store)
        const page = await browser.newPage()

        await page.setViewport({ width: 1920, height: 1080 })
        await page.setUserAgent(randomUserAgent())

        const headers: Record<string, string> = {
          'Accept-Language': 'en-US,en;q=0.9',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
          ...(strategy.getHeaders?.() || {}),
        }
        await page.setExtraHTTPHeaders(headers)

        await page.setRequestInterception(true)
        page.on('request', (req) => {
          const type = req.resourceType()
          if (['image', 'font', 'media', 'stylesheet'].includes(type)) {
            req.abort()
          } else {
            req.continue()
          }
        })

        await page.goto(url, { waitUntil: 'networkidle2', timeout: 45000 })

        if (strategy.waitAfterNav) {
          await strategy.waitAfterNav(page)
        } else {
          const delay = 2000 + Math.random() * 3000
          await new Promise((resolve) => setTimeout(resolve, delay))
        }

        const result = await strategy.extract(page)
        await page.close()

        if (result.price === null) {
          results.push(new Error('Could not extract price from the page'))
        } else {
          results.push({
            name: result.name || 'Unknown Product',
            price: result.price,
            currency: result.currency,
            imageUrl: result.imageUrl,
            store,
          })
        }
      } catch (err) {
        results.push(err instanceof Error ? err : new Error(String(err)))
      }
    }
  } finally {
    if (browser) {
      await browser.close()
    }
  }

  return results
}
