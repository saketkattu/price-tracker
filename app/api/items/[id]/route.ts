import { NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import type { ApiError } from '@/lib/types'

interface RouteParams {
  params: Promise<{ id: string }>
}

/**
 * DELETE /api/items/[id]
 * Delete a tracked item
 */
export async function DELETE(request: Request, { params }: RouteParams) {
  try {
    const { id } = await params
    const supabase = await createClient()

    // Validate UUID format
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    if (!uuidRegex.test(id)) {
      return NextResponse.json<ApiError>(
        { error: 'Invalid item ID format' },
        { status: 400 }
      )
    }

    // Delete the item
    const { error: deleteError, count } = await supabase
      .from('tracked_items')
      .delete()
      .eq('id', id)

    if (deleteError) {
      console.error('Delete error:', deleteError)
      return NextResponse.json<ApiError>(
        { error: 'Failed to delete item', details: deleteError.message },
        { status: 500 }
      )
    }

    if (count === 0) {
      return NextResponse.json<ApiError>(
        { error: 'Item not found' },
        { status: 404 }
      )
    }

    return NextResponse.json({ success: true }, { status: 200 })
  } catch (error) {
    console.error('Unexpected error:', error)
    return NextResponse.json<ApiError>(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
