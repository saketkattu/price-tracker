'use client';

import useSWR from 'swr';
import { ShoppingBag, Loader2, AlertCircle } from 'lucide-react';
import { ItemCard } from '@/components/ItemCard';
import { AddItemModal } from '@/components/AddItemModal';
import styles from './page.module.css';
import type { TrackedItem, AddItemResponse, ApiError } from '@/lib/types';

const fetcher = (url: string) => fetch(url).then((res) => {
  if (!res.ok) throw new Error('Failed to fetch data');
  return res.json();
});

export default function Dashboard() {
  const { data: items, error, isLoading, mutate } = useSWR<TrackedItem[]>('/api/items', fetcher);

  const handleAddItem = async (url: string) => {
    try {
      const res = await fetch('/api/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      });

      if (!res.ok) {
        const errorData: ApiError = await res.json();
        throw new Error(errorData.error || 'Failed to add item');
      }

      const { item }: AddItemResponse = await res.json();

      // Optimistic update or revalidation
      mutate([...(items || []), item], false); // Optimistic append
      mutate(); // Trigger re-fetch to be sure

      // Optional: Show success toast (not implemented yet)
    } catch (err) {
      console.error(err);
      alert(err instanceof Error ? err.message : 'Failed to add item');
      throw err; // Propagate to Modal for error handling if needed
    }
  };

  const handleDeleteItem = async (id: string) => {
    try {
      // Optimistic update
      mutate(items?.filter(item => item.id !== id), false);

      const res = await fetch(`/api/items/${id}`, {
        method: 'DELETE',
      });

      if (!res.ok) {
        throw new Error('Failed to delete item');
      }

      mutate(); // Revalidate
    } catch (err) {
      console.error(err);
      alert('Failed to delete item');
      mutate(); // Revert on error
    }
  };

  if (isLoading) {
    return (
      <main className={styles.main}>
        <div className={styles.container}>
          <div className={styles.loadingContainer}>
            <Loader2 size={40} className={styles.spinner} />
            <p>Loading your tracked items...</p>
          </div>
        </div>
      </main>
    );
  }

  if (error) {
    return (
      <main className={styles.main}>
        <div className={styles.container}>
          <div className={styles.errorContainer}>
            <AlertCircle size={48} />
            <h2>Something went wrong</h2>
            <p>We couldn't load your items. Please check your connection.</p>
            <button onClick={() => mutate()} className={styles.retryButton}>
              Try Again
            </button>
          </div>
        </div>
      </main>
    );
  }

  const hasItems = items && items.length > 0;

  return (
    <main className={styles.main}>
      <div className={styles.container}>
        <header className={styles.header}>
          <h1 className={styles.title}>Dashboard</h1>
          <p className={styles.subtitle}>
            {hasItems
              ? `Tracking ${items.length} product${items.length === 1 ? '' : 's'}`
              : 'Start tracking prices today'}
          </p>
        </header>

        {hasItems ? (
          <div className={styles.grid}>
            {items.map((item) => (
              <ItemCard
                key={item.id}
                item={item}
                onDelete={() => handleDeleteItem(item.id)}
              />
            ))}
          </div>
        ) : (
          <div className={styles.emptyState}>
            <ShoppingBag className={styles.emptyIcon} />
            <h3 className={styles.emptyTitle}>No items yet</h3>
            <p className={styles.emptyText}>
              Add a product URL from your favorite store to start tracking its price history.
            </p>
          </div>
        )}
      </div>

      <AddItemModal onAdd={handleAddItem} />
    </main>
  );
}
