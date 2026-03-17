import { NextResponse } from 'next/server'
import { createAdminClient } from '@/utils/supabase/server'
import { scrapeProductData, scrapeBatch } from '@/lib/scraper'
import { sendPriceAlert } from '@/lib/email'
import { detectStore, getStrategy } from '@/lib/stores'
import type { StoreType } from '@/lib/stores'
import type { TrackedItem } from '@/lib/types'

// Vercel cron runtime config
export const maxDuration = 300 // 5 minutes max execution time

// Safety margin: stop processing 10 seconds before timeout
const TIME_BUDGET_MS = (maxDuration - 10) * 1000

// Max consecutive failures before deprioritizing an item
const MAX_CONSECUTIVE_FAILURES = 5

// Shopify items can be fetched in parallel without a browser
const SHOPIFY_CONCURRENCY = 5

/**
 * GET /api/cron/check-prices
 * Cron job to check all tracked item prices.
 * Scheduled: every 2 hours (requires Vercel Pro plan).
 * Fallback for hobby plan: daily at 08:00 UTC.
 */
export async function GET(request: Request) {
  const startTime = Date.now()

  try {
    // Verify cron secret for security
    const authHeader = request.headers.get('authorization')
    const cronSecret = process.env.CRON_SECRET

    if (!cronSecret) {
      console.error('CRON_SECRET not configured')
      return NextResponse.json(
        { error: 'Server configuration error' },
        { status: 500 }
      )
    }

    if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }

    const supabase = createAdminClient()

    const notificationEmail = process.env.NOTIFICATION_EMAIL
    if (!notificationEmail) {
      console.error('NOTIFICATION_EMAIL not configured')
      return NextResponse.json(
        { error: 'Notification email not configured' },
        { status: 500 }
      )
    }

    // Fetch all tracked items, ordered by oldest-checked first
    const { data: items, error: fetchError } = await supabase
      .from('tracked_items')
      .select('*')
      .order('last_checked', { ascending: true })

    if (fetchError) {
      console.error('Failed to fetch items:', fetchError)
      return NextResponse.json(
        { error: 'Database error', details: fetchError.message },
        { status: 500 }
      )
    }

    if (!items || items.length === 0) {
      return NextResponse.json({
        message: 'No items to check',
        checked: 0,
        updated: 0,
        errors: 0,
      })
    }

    const results = {
      checked: 0,
      updated: 0,
      errors: 0,
      notifications: 0,
      skipped: 0,
    }

    // Detect store types for items that don't have one yet
    const typedItems: (TrackedItem & { store: StoreType; currency: string })[] = []
    for (const item of items as (TrackedItem & { store?: string; currency?: string; consecutive_failures?: number })[]) {
      // Skip items that keep failing (check them only once per day — if last_checked > 24h ago, retry)
      if (
        item.consecutive_failures &&
        item.consecutive_failures >= MAX_CONSECUTIVE_FAILURES
      ) {
        const lastChecked = new Date(item.last_checked).getTime()
        const hoursSinceCheck = (Date.now() - lastChecked) / (1000 * 60 * 60)
        if (hoursSinceCheck < 24) {
          results.skipped++
          continue
        }
      }

      let store: StoreType = (item.store as StoreType) || 'generic'
      if (!item.store) {
        try {
          store = await detectStore(item.url)
          // Persist detected store type
          await supabase
            .from('tracked_items')
            .update({ store })
            .eq('id', item.id)
        } catch {
          store = 'generic'
        }
      }

      typedItems.push({
        ...item,
        store,
        currency: item.currency || 'INR',
      })
    }

    // Separate items by whether they can skip the browser
    const shopifyItems = typedItems.filter((item) => {
      const strategy = getStrategy(item.store)
      return !!strategy.fetch
    })
    const browserItems = typedItems.filter((item) => {
      const strategy = getStrategy(item.store)
      return !strategy.fetch
    })

    // Phase 1: Parallel fetch for Shopify (and other API-based) items
    if (shopifyItems.length > 0) {
      const chunks: typeof shopifyItems[] = []
      for (let i = 0; i < shopifyItems.length; i += SHOPIFY_CONCURRENCY) {
        chunks.push(shopifyItems.slice(i, i + SHOPIFY_CONCURRENCY))
      }

      for (const chunk of chunks) {
        if (Date.now() - startTime > TIME_BUDGET_MS) break

        const fetchResults = await Promise.allSettled(
          chunk.map((item) => scrapeProductData(item.url, item.store))
        )

        for (let i = 0; i < chunk.length; i++) {
          const item = chunk[i]
          const fetchResult = fetchResults[i]
          results.checked++

          if (fetchResult.status === 'rejected') {
            console.error(`Failed to scrape item ${item.id} (${item.url}):`, fetchResult.reason)
            results.errors++
            await supabase
              .from('tracked_items')
              .update({
                last_error: String(fetchResult.reason),
                consecutive_failures: (item as TrackedItem & { consecutive_failures?: number }).consecutive_failures
                  ? ((item as TrackedItem & { consecutive_failures?: number }).consecutive_failures ?? 0) + 1
                  : 1,
                last_checked: new Date().toISOString(),
              })
              .eq('id', item.id)
            continue
          }

          await processScrapedResult(supabase, item, fetchResult.value, notificationEmail, results)
        }
      }
    }

    // Phase 2: Sequential browser-based scraping with shared browser
    if (browserItems.length > 0 && Date.now() - startTime < TIME_BUDGET_MS) {
      const batchInput = browserItems.map((item) => ({
        url: item.url,
        store: item.store,
      }))

      const batchResults = await scrapeBatch(batchInput)

      for (let i = 0; i < browserItems.length; i++) {
        if (Date.now() - startTime > TIME_BUDGET_MS) {
          console.log('Time budget exceeded, stopping browser scraping')
          break
        }

        const item = browserItems[i]
        const scrapeResult = batchResults[i]
        results.checked++

        if (scrapeResult instanceof Error) {
          console.error(`Failed to scrape item ${item.id} (${item.url}):`, scrapeResult.message)
          results.errors++
          await supabase
            .from('tracked_items')
            .update({
              last_error: scrapeResult.message,
              consecutive_failures: (item as TrackedItem & { consecutive_failures?: number }).consecutive_failures
                ? ((item as TrackedItem & { consecutive_failures?: number }).consecutive_failures ?? 0) + 1
                : 1,
              last_checked: new Date().toISOString(),
            })
            .eq('id', item.id)
          continue
        }

        await processScrapedResult(supabase, item, scrapeResult, notificationEmail, results)
      }
    }

    console.log('Cron job completed:', results)

    return NextResponse.json({
      message: 'Price check completed',
      ...results,
    })
  } catch (error) {
    console.error('Cron job failed:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

async function processScrapedResult(
  supabase: ReturnType<typeof createAdminClient>,
  item: TrackedItem & { store: StoreType; currency: string },
  scraped: { name: string; price: number; currency: string; imageUrl: string | null },
  notificationEmail: string,
  results: { updated: number; notifications: number }
) {
  const priceChanged = scraped.price !== item.current_price

  if (priceChanged) {
    const { error: updateError } = await supabase
      .from('tracked_items')
      .update({
        previous_price: item.current_price,
        current_price: scraped.price,
        last_checked: new Date().toISOString(),
        name: scraped.name || item.name,
        image_url: scraped.imageUrl || item.image_url,
        currency: scraped.currency,
        consecutive_failures: 0,
        last_error: null,
      })
      .eq('id', item.id)

    if (updateError) {
      console.error(`Failed to update item ${item.id}:`, updateError)
      return
    }

    results.updated++

    try {
      await sendPriceAlert({
        to: notificationEmail,
        productName: item.name,
        oldPrice: item.current_price,
        newPrice: scraped.price,
        url: item.url,
        imageUrl: item.image_url,
        currency: scraped.currency,
      })
      results.notifications++
    } catch (emailError) {
      console.error(`Failed to send email for item ${item.id}:`, emailError)
    }
  } else {
    await supabase
      .from('tracked_items')
      .update({
        last_checked: new Date().toISOString(),
        currency: scraped.currency,
        consecutive_failures: 0,
        last_error: null,
      })
      .eq('id', item.id)
  }
}
