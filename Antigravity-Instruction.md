# Context & Plan: Frontend Implementation (Antigravity)

  

## Role Overview

You are responsible for the **User Interface and User Experience** of the PriceTracker application.

**Your Goal:** Create a stunning, responsive, and mobile-first PWA that consumes the backend APIs.

  

## Tech Stack

*   **Framework:** Next.js 15 (App Router)

*   **Styling:** Vanilla CSS (CSS Modules + Variables)

*   **Icons:** Lucide React or similar

*   **State/Data:** SWR or React Query (client-side fetching)

  

## Action Plan

  

### 1. Project Scaffolding

*   Initialize Next.js app.

*   **Design System:**

    *   Define CSS Variables in `globals.css` (Colors, Spacing, Radius).

    *   Implement "Dark/Light" theme base.

  

### 2. Authentication UI

*   **Page:** `/login`

    *   Simple, centered card with "Continue with Google" button.

    *   Handle redirect logic (if session exists -> redirect to Dashboard).

  

### 3. Core Components

*   **`ItemCard`**:

    *   Display Image, Title (truncated).

    *   Price Display (Large typography).

    *   "Check Now" or "Visit" button.

    *   Visual indicator for "Last Checked" time.

*   **`AddItemModal`**:

    *   Floating Action Button (FAB) availability on mobile.

    *   Input: `https://...`

    *   Loading state: "Scraping product details..." (while backend processes POST /api/items).

  

### 4. Dashboard Layout (`/page.tsx` or `/dashboard/page.tsx`)

*   **Mobile:** Single column stack.

*   **Desktop:** 3-column responsive grid.

*   **Empty State:** "No items being tracked yet. Add one!"

  

### 5. Data Integration

*   Use `fetch` to call:

    *   `GET /api/items` (Load dashboard)

    *   `POST /api/items` (Add new)

    *   `DELETE /api/items/[id]` (Remove)

*   **Optimistic UI:** If possible, show the added item immediately or a skeleton while loading.

  

## Handshake with Backend

*   **Contract:** Expect `id`, `name`, `price`, `image`, `url` fields from the API.

*   **Mocking:** If the backend isn't ready, stub the `GET` request with dummy JSON data to perfect the UI layout first.This is your new *vault*.

