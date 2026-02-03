import { NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { scrapeProductData } from '@/lib/scraper'
import type { ApiError } from '@/lib/types'

interface RouteParams {
    params: Promise<{ id: string }>
}

/**
 * POST /api/items/[id]/refresh
 * Manually refresh the price of a specific item
 */
export async function POST(request: Request, { params }: RouteParams) {
    try {
        const { id } = await params
        const supabase = await createClient()

        // 1. Get the item's URL
        const { data: item, error: fetchError } = await supabase
            .from('tracked_items')
            .select('url, current_price, image_url')
            .eq('id', id)
            .single()

        if (fetchError || !item) {
            return NextResponse.json<ApiError>(
                { error: 'Item not found' },
                { status: 404 }
            )
        }

        // 2. Scrape fresh data
        let scrapedData
        try {
            scrapedData = await scrapeProductData(item.url)
        } catch (scrapeError) {
            console.error('Scraping error:', scrapeError)
            return NextResponse.json<ApiError>(
                { error: 'Failed to refresh price', details: scrapeError instanceof Error ? scrapeError.message : 'Unknown error' },
                { status: 422 }
            )
        }

        // 3. Update database
        // Only update previous_price if the price has actually changed
        const updates: any = {
            current_price: scrapedData.price,
            last_checked: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            name: scrapedData.name, // optionally update name/image if they changed
            image_url: scrapedData.imageUrl || item.image_url // keep old image if scrape fails to get new one
        }

        if (scrapedData.price !== item.current_price) {
            updates.previous_price = item.current_price
        }

        const { data: updatedItem, error: updateError } = await supabase
            .from('tracked_items')
            .update(updates)
            .eq('id', id)
            .select()
            .single()

        if (updateError) {
            return NextResponse.json<ApiError>(
                { error: 'Failed to save updates', details: updateError.message },
                { status: 500 }
            )
        }

        return NextResponse.json({ item: updatedItem })
    } catch (error) {
        console.error('Unexpected error:', error)
        return NextResponse.json<ApiError>(
            { error: 'Internal server error' },
            { status: 500 }
        )
    }
}
