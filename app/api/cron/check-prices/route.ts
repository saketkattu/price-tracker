import { NextResponse } from 'next/server'
import { createAdminClient } from '@/utils/supabase/server'
import { scrapeProductData } from '@/lib/scraper'
import { sendPriceAlert } from '@/lib/email'
import type { TrackedItem } from '@/lib/types'

// Vercel cron runtime config
export const maxDuration = 300 // 5 minutes max execution time

/**
 * GET /api/cron/check-prices
 * Cron job to check all tracked item prices
 * Scheduled: Monday & Wednesday at 08:00 AM IST (30 2 * * 1,3 UTC)
 */
export async function GET(request: Request) {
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

    // Get notification email from env
    const notificationEmail = process.env.NOTIFICATION_EMAIL

    if (!notificationEmail) {
      console.error('NOTIFICATION_EMAIL not configured')
      return NextResponse.json(
        { error: 'Notification email not configured' },
        { status: 500 }
      )
    }

    // Fetch all tracked items
    const { data: items, error: fetchError } = await supabase
      .from('tracked_items')
      .select('*')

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

    // Process each item
    const results = {
      checked: 0,
      updated: 0,
      errors: 0,
      notifications: 0,
    }

    for (const item of items as TrackedItem[]) {
      results.checked++

      try {
        // Scrape current price
        const scraped = await scrapeProductData(item.url)

        // Check if price changed
        const priceChanged = scraped.price !== item.current_price

        if (priceChanged) {
          // Update database with new price
          const { error: updateError } = await supabase
            .from('tracked_items')
            .update({
              previous_price: item.current_price,
              current_price: scraped.price,
              last_checked: new Date().toISOString(),
              // Also update name and image if they changed
              name: scraped.name || item.name,
              image_url: scraped.imageUrl || item.image_url,
            })
            .eq('id', item.id)

          if (updateError) {
            console.error(`Failed to update item ${item.id}:`, updateError)
            results.errors++
            continue
          }

          results.updated++

          // Send email notification
          try {
            await sendPriceAlert({
              to: notificationEmail,
              productName: item.name,
              oldPrice: item.current_price,
              newPrice: scraped.price,
              url: item.url,
              imageUrl: item.image_url,
            })
            results.notifications++
          } catch (emailError) {
            console.error(`Failed to send email for item ${item.id}:`, emailError)
          }
        } else {
          // Just update last_checked timestamp
          await supabase
            .from('tracked_items')
            .update({ last_checked: new Date().toISOString() })
            .eq('id', item.id)
        }

        // Add a small delay between requests to avoid rate limiting
        await new Promise((resolve) => setTimeout(resolve, 1000))
      } catch (scrapeError) {
        console.error(`Failed to scrape item ${item.id} (${item.url}):`, scrapeError)
        results.errors++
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
