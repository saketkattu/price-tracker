import { NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { scrapeProductData } from '@/lib/scraper'
import type { TrackedItem, ApiError, AddItemRequest } from '@/lib/types'

/**
 * GET /api/items
 * Fetch all tracked items
 */
export async function GET() {
  try {
    const supabase = await createClient()

    // Fetch all items
    const { data: items, error } = await supabase
      .from('tracked_items')
      .select('*')
      .order('created_at', { ascending: false })

    if (error) {
      console.error('Database error:', error)
      return NextResponse.json<ApiError>(
        { error: 'Failed to fetch items', details: error.message },
        { status: 500 }
      )
    }

    return NextResponse.json<TrackedItem[]>(items || [])
  } catch (error) {
    console.error('Unexpected error:', error)
    return NextResponse.json<ApiError>(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

/**
 * POST /api/items
 * Add a new tracked item - scrapes the URL and stores the data
 */
export async function POST(request: Request) {
  try {
    const supabase = await createClient()

    // Parse request body
    const body: AddItemRequest = await request.json()

    if (!body.url) {
      return NextResponse.json<ApiError>(
        { error: 'URL is required' },
        { status: 400 }
      )
    }

    // Validate URL
    try {
      new URL(body.url)
    } catch {
      return NextResponse.json<ApiError>(
        { error: 'Invalid URL format' },
        { status: 400 }
      )
    }

    // Check for duplicate URL
    const { data: existing } = await supabase
      .from('tracked_items')
      .select('id')
      .eq('url', body.url)
      .single()

    if (existing) {
      return NextResponse.json<ApiError>(
        { error: 'You are already tracking this URL' },
        { status: 409 }
      )
    }

    // Scrape the URL
    let scrapedData
    try {
      scrapedData = await scrapeProductData(body.url)
    } catch (scrapeError) {
      console.error('Scraping error:', scrapeError)
      return NextResponse.json<ApiError>(
        {
          error: 'Failed to scrape product data',
          details: scrapeError instanceof Error ? scrapeError.message : 'Unknown error',
        },
        { status: 422 }
      )
    }

    // Insert into database
    const { data: item, error: insertError } = await supabase
      .from('tracked_items')
      .insert({
        url: body.url,
        name: scrapedData.name,
        image_url: scrapedData.imageUrl,
        current_price: scrapedData.price,
        last_checked: new Date().toISOString(),
      })
      .select()
      .single()

    if (insertError) {
      console.error('Insert error:', insertError)
      return NextResponse.json<ApiError>(
        { error: 'Failed to save item', details: insertError.message },
        { status: 500 }
      )
    }

    return NextResponse.json({ item }, { status: 201 })
  } catch (error) {
    console.error('Unexpected error:', error)
    return NextResponse.json<ApiError>(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
