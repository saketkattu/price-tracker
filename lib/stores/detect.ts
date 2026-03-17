import type { StoreType } from './types'

const HOSTNAME_MAP: Record<string, StoreType> = {
  'amazon.in': 'amazon_in',
  'www.amazon.in': 'amazon_in',
  'flipkart.com': 'flipkart',
  'www.flipkart.com': 'flipkart',
  'zara.com': 'zara',
  'www.zara.com': 'zara',
  'hm.com': 'hm',
  'www.hm.com': 'hm',
  'www2.hm.com': 'hm',
  'uniqlo.com': 'uniqlo',
  'www.uniqlo.com': 'uniqlo',
}

/**
 * Detect which store a URL belongs to.
 * Returns a StoreType identifier used to pick the right scraping strategy.
 */
export async function detectStore(url: string): Promise<StoreType> {
  let hostname: string
  try {
    hostname = new URL(url).hostname.toLowerCase()
  } catch {
    return 'generic'
  }

  // Direct hostname match
  const direct = HOSTNAME_MAP[hostname]
  if (direct) return direct

  // Partial hostname match (subdomains like dl.flipkart.com)
  for (const [domain, store] of Object.entries(HOSTNAME_MAP)) {
    if (hostname.endsWith(`.${domain}`)) return store
  }

  // Shopify detection: try the JSON API endpoint
  if (await isShopifyStore(url)) return 'shopify'

  return 'generic'
}

async function isShopifyStore(url: string): Promise<boolean> {
  try {
    const parsed = new URL(url)
    const pathParts = parsed.pathname.split('/').filter(Boolean)

    // Check if URL has /products/[handle] pattern
    const productsIdx = pathParts.indexOf('products')
    if (productsIdx === -1 || !pathParts[productsIdx + 1]) return false

    const handle = pathParts[productsIdx + 1]
    const jsonUrl = `${parsed.origin}/products/${handle}.json`

    const res = await fetch(jsonUrl, {
      method: 'GET',
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; PriceTracker/1.0)' },
      signal: AbortSignal.timeout(5000),
    })

    if (!res.ok) return false

    const data = await res.json()
    return data && typeof data.product === 'object'
  } catch {
    return false
  }
}
