/**
 * Shared helpers for store strategies.
 * Note: These are used in Node.js context, not in page.evaluate() browser context.
 */

/**
 * Clean and parse price string to number.
 * Handles formats like: ₹1,299.00, $99.99, 1,234, etc.
 */
export function parsePrice(priceStr: string): { value: number; currency: string } | null {
  if (!priceStr) return null

  // Detect currency from symbol
  let currency = 'INR'
  if (priceStr.includes('$')) currency = 'USD'
  else if (priceStr.includes('€')) currency = 'EUR'
  else if (priceStr.includes('£')) currency = 'GBP'
  else if (priceStr.includes('¥')) currency = 'JPY'
  else if (priceStr.includes('₹')) currency = 'INR'

  const cleaned = priceStr
    .replace(/[₹$€£¥]/g, '')
    .replace(/,/g, '')
    .replace(/\s/g, '')
    .trim()

  const match = cleaned.match(/[\d.]+/)
  if (!match) return null

  const parsed = parseFloat(match[0])
  return isNaN(parsed) ? null : { value: parsed, currency }
}

/**
 * Extract product data from JSON-LD on a page (Node.js helper for pre-parsed HTML).
 * Not used inside page.evaluate — this is for cases where we already have the HTML string.
 */
export function extractJsonLd(html: string): { name?: string; price?: string; currency?: string; image?: string } | null {
  const regex = /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi
  let match
  while ((match = regex.exec(html)) !== null) {
    try {
      const data = JSON.parse(match[1])
      const items = Array.isArray(data) ? data : [data]
      for (const item of items) {
        const product = item['@type'] === 'Product' ? item : item['@graph']?.find((i: { '@type': string }) => i['@type'] === 'Product')
        if (product) {
          const offer = product.offers
            ? (Array.isArray(product.offers) ? product.offers[0] : product.offers)
            : null
          return {
            name: product.name,
            price: offer?.price?.toString() || offer?.lowPrice?.toString(),
            currency: offer?.priceCurrency,
            image: product.image?.url || (Array.isArray(product.image) ? product.image[0] : product.image),
          }
        }
      }
    } catch { /* ignore */ }
  }
  return null
}

/**
 * Extract OG meta content (for pre-parsed HTML).
 */
export function extractMeta(html: string, property: string): string | null {
  const regex = new RegExp(`<meta[^>]*(?:property|name)="${property}"[^>]*content="([^"]*)"`, 'i')
  const match = html.match(regex)
  return match?.[1] || null
}
