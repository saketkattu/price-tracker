import puppeteer from 'puppeteer-core'
import chromium from '@sparticuz/chromium'

export interface ScrapedData {
  name: string
  price: number
  imageUrl: string | null
}

/**
 * Clean and parse price string to number
 * Handles formats like: ₹1,299.00, $99.99, 1,234, etc.
 */
export function parsePrice(priceStr: string): number | null {
  if (!priceStr) return null

  // Remove currency symbols and whitespace
  const cleaned = priceStr
    .replace(/[₹$€£¥]/g, '')
    .replace(/,/g, '')
    .replace(/\s/g, '')
    .trim()

  // Extract first number pattern (handles cases like "1299.00 - 1599.00")
  const match = cleaned.match(/[\d.]+/)
  if (!match) return null

  const parsed = parseFloat(match[0])
  return isNaN(parsed) ? null : parsed
}

/**
 * Scrape product data from a URL using Puppeteer
 */
export async function scrapeProductData(url: string): Promise<ScrapedData> {
  let browser = null

  try {
    // Configure browser for serverless environment
    const isLocal = process.env.NODE_ENV === 'development'

    if (isLocal) {
      // For local development, use installed Chrome
      browser = await puppeteer.launch({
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
    } else {
      // For serverless (Vercel), use @sparticuz/chromium
      browser = await puppeteer.launch({
        args: [...chromium.args, '--disable-blink-features=AutomationControlled'],
        defaultViewport: { width: 1920, height: 1080 },
        executablePath: await chromium.executablePath(),
        headless: true,
      })
    }

    const page = await browser.newPage()

    // Set viewport
    await page.setViewport({ width: 1920, height: 1080 })

    // Set user agent to avoid bot detection
    await page.setUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    )

    // Set extra headers
    await page.setExtraHTTPHeaders({
      'Accept-Language': 'en-US,en;q=0.9',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
    })

    // Navigate to the URL with networkidle2 for better content loading
    await page.goto(url, {
      waitUntil: 'networkidle2',
      timeout: 45000,
    })

    // Wait for dynamic content
    await new Promise((resolve) => setTimeout(resolve, 3000))

    // Extract data using multiple strategies
    const data = await page.evaluate(() => {
      // Helper function to get meta content
      const getMeta = (property: string): string | null => {
        const meta =
          document.querySelector(`meta[property="${property}"]`) ||
          document.querySelector(`meta[name="${property}"]`)
        return meta?.getAttribute('content') || null
      }

      // Helper to get text content safely
      const getText = (selector: string): string | null => {
        const el = document.querySelector(selector)
        return el?.textContent?.trim() || null
      }

      // Strategy 1: OpenGraph tags
      let name = getMeta('og:title')
      let price = getMeta('og:price:amount') || getMeta('product:price:amount')
      let image = getMeta('og:image')

      // Strategy 2: Schema.org JSON-LD
      const ldJsonScripts = document.querySelectorAll('script[type="application/ld+json"]')
      for (const script of ldJsonScripts) {
        try {
          const jsonData = JSON.parse(script.textContent || '')

          // Handle array of items
          const items = Array.isArray(jsonData) ? jsonData : [jsonData]

          for (const item of items) {
            const product = item['@type'] === 'Product' ? item :
              item['@graph']?.find((i: { '@type': string }) => i['@type'] === 'Product')

            if (product) {
              name = name || product.name
              image = image || product.image?.url || product.image?.[0] || product.image
              if (product.offers) {
                const offer = Array.isArray(product.offers) ? product.offers[0] : product.offers
                price = price || offer.price?.toString() || offer.lowPrice?.toString()
              }
            }
          }
        } catch {
          // JSON parse failed, continue
        }
      }

      // Strategy 3: Site-specific selectors

      // Amazon India selectors
      if (!price) {
        const amazonSelectors = [
          '.a-price .a-offscreen',
          '#priceblock_ourprice',
          '#priceblock_dealprice',
          '#corePrice_feature_div .a-offscreen',
          '.priceToPay .a-offscreen',
          '#apex_offerDisplay_desktop .a-offscreen',
          '.a-price-whole',
        ]
        for (const selector of amazonSelectors) {
          const text = getText(selector)
          if (text && /[\d₹]/.test(text)) {
            price = text
            break
          }
        }
      }

      // Flipkart selectors
      if (!price) {
        const flipkartSelectors = [
          '._30jeq3',
          '._30jeq3._16Jk6d',
          '.CEmiEU div._30jeq3',
          '._25b18c ._30jeq3',
        ]
        for (const selector of flipkartSelectors) {
          const text = getText(selector)
          if (text && /[\d₹]/.test(text)) {
            price = text
            break
          }
        }
      }

      // Generic price selectors
      if (!price) {
        const genericSelectors = [
          '[data-price]',
          '.price',
          '.product-price',
          '.current-price',
          '.sale-price',
          '[itemprop="price"]',
        ]

        for (const selector of genericSelectors) {
          const el = document.querySelector(selector)
          if (el) {
            const text = el.getAttribute('data-price') || el.getAttribute('content') || el.textContent
            if (text && /[\d₹$€£¥]/.test(text)) {
              price = text
              break
            }
          }
        }
      }

      // Last resort: find any element with price-like content
      if (!price) {
        const allElements = document.querySelectorAll('*')
        for (const el of allElements) {
          if (el.children.length === 0) {
            const text = el.textContent?.trim()
            if (text && /^[₹$€£¥]?\s*[\d,]+\.?\d*$/.test(text) && text.length < 15) {
              price = text
              break
            }
          }
        }
      }

      // Name fallbacks
      if (!name) {
        name = getText('h1') || getText('#productTitle') || getText('.product-title') || document.title
      }

      // Image fallbacks
      if (!image) {
        const imgSelectors = [
          '#landingImage',
          '.product-image img',
          '[data-old-hires]',
          '.imgTagWrapper img',
          '._396cs4',
        ]
        for (const selector of imgSelectors) {
          const img = document.querySelector(selector) as HTMLImageElement
          if (img) {
            image = img.getAttribute('data-old-hires') || img.src
            break
          }
        }
      }

      return { name, price, image }
    })

    const parsedPrice = parsePrice(data.price || '')

    if (!parsedPrice) {
      throw new Error('Could not extract price from the page')
    }

    return {
      name: data.name || 'Unknown Product',
      price: parsedPrice,
      imageUrl: data.image,
    }
  } finally {
    if (browser) {
      await browser.close()
    }
  }
}
