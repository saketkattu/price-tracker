export interface TrackedItem {
  id: string
  url: string
  name: string
  image_url: string | null
  current_price: number
  previous_price: number | null
  last_checked: string
  created_at: string
  updated_at: string
  store: string | null
  currency: string
  last_error: string | null
  consecutive_failures: number
}

export interface ApiError {
  error: string
  details?: string
}

export interface AddItemRequest {
  url: string
}

export interface AddItemResponse {
  item: TrackedItem
}
