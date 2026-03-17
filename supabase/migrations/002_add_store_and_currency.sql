-- Add store, currency, and error tracking columns to tracked_items
-- Run this in your Supabase SQL Editor

ALTER TABLE tracked_items
  ADD COLUMN IF NOT EXISTS store TEXT,
  ADD COLUMN IF NOT EXISTS currency TEXT DEFAULT 'INR',
  ADD COLUMN IF NOT EXISTS last_error TEXT,
  ADD COLUMN IF NOT EXISTS consecutive_failures INTEGER DEFAULT 0;

-- Index for prioritizing items by last_checked (oldest first for cron)
CREATE INDEX IF NOT EXISTS idx_tracked_items_last_checked ON tracked_items(last_checked ASC);

-- Index for filtering by store type
CREATE INDEX IF NOT EXISTS idx_tracked_items_store ON tracked_items(store);
