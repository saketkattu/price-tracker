# Context & Plan: Backend Implementation (Claude Code)

  

## 1. Project Overview & Requirements

**Product:** PriceTracker MVP

**Goal:** A personal utility tool to track product prices from e-commerce URLs and receive email notifications when prices change.

**Platform:** Mobile-First Web Application (PWA).

  

### Key Features (Backend Focused):

*   **Authentication:** Google OAuth 2.0 (via Supabase Auth).

*   **Price Tracking:**

    *   **Schedule:** Monday & Wednesday at 08:00 AM IST (Cron: `30 2 * * 1,3` UTC).

    *   **Logic:**

        1.  Cron triggers `/api/cron/check-prices`.

        2.  Scraper visits URL -> Extracts Price & Title.

        3.  Clean price (remove '₹', ',', '$') -> Convert to Float.

        4.  **IF** `current_price != stored_price`: Update DB -> Send Email.

        5.  **ELSE**: Update `last_checked_at` only.

*   **Notifications:** Send email via Resend when a significant price change is detected.

  

## 2. Role Overview

You are responsible for the **Backend, Database, and Logic** of the PriceTracker application.

**Your Goal:** Provide a robust data layer and API for the Frontend (built by Antigravity) to consume.

  

## 3. Tech Stack

*   **Framework:** Next.js 15 (App Router) - *Shared codebase*

*   **Database:** Supabase (PostgreSQL)

*   **Scraping:** Puppeteer (`puppeteer-core` + `@sparticuz/chromium`) for serverless environments.

*   **Cron:** Vercel Cron

*   **Notifications:** Resend

  

## 4. Action Plan

  

### Step 1: Database & Auth Setup

*   Initialize Supabase client helper (`utils/supabase/server.ts`).

*   **Schema Definition:**

    *   `users` (handled by Supabase Auth).

    *   `tracked_items`:

        *   `id` (uuid, pk)

        *   `user_id` (uuid, fk)

        *   `url` (text)

        *   `name` (text, scraped title)

        *   `image_url` (text, scraped OG image)

        *   `current_price` (numeric)

        *   `last_checked` (timestamp)

*   **Security:** Enable RLS (Row Level Security) so users can only access their own items.

  

### Step 2: API Development

Create the following route handlers:

  

*   **POST `/api/items`**

    *   **Input:** `{ url: string }`

    *   **Action:**

        1.  Scrape the URL immediately to get initial metadata (Name, Image, Price).

        2.  Clean and parse the price.

        3.  Insert into `tracked_items`.

    *   **Output:** The created item object.

  

*   **GET `/api/items`**

    *   **Action:** Fetch all items for the authenticated user.

    *   **Output:** JSON array of items.

  

*   **DELETE `/api/items/[id]`**

    *   **Action:** Delete item.

  

### Step 3: Core Logic (The Scraper)

*   Implement the content extraction logic.

*   **Focus:** Robustness. Handle different currency symbols like '₹', '$' and remove commas before saving storage.

*   **Selectors:** Fallback strategy (OpenGraph Price -> Schema.org -> DOM queries).

*   **File:** `lib/scraper.ts` (or similar).

  

### Step 4: Cron Job

*   **GET `/api/cron/check-prices`**

    *   **Security:** Check `Authorization` header against `CRON_SECRET`.

    *   **Logic:**

        1.  Fetch *all* active items.

        2.  Loop and re-scrape current prices.

        3.  If `new_price != old_price`:

            *   Update `current_price` and `last_checked` in DB.

            *   Trigger Email Notification.

        4.  Else:

            *   Update `last_checked` only.

  

### Step 5: Email Notifications

*   Use `Resend` SDK.

*   **Subject:** "Price Alert: [Product Name] price changed!"

*   **Body:** "The price for [Product] has changed from [Old Price] to [New Price]. Link: [URL]"

  

## 5. Handshake with Frontend

*   **Contract:** Expect `id`, `name`, `price`, `image`, `url` fields from the API.

*   **Mocking:** If the backend isn't ready, stub the `GET` request with dummy JSON data to perfect the UI layout first.