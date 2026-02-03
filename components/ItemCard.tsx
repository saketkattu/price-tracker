import { useState } from 'react';
import Image from 'next/image';
import { ExternalLink, Clock, Trash2, TrendingDown, TrendingUp, RefreshCcw } from 'lucide-react';
import type { TrackedItem } from '@/lib/types';
import styles from './ItemCard.module.css';
import { useSWRConfig } from 'swr';

interface ItemCardProps {
    item: TrackedItem;
    onDelete?: () => Promise<void>;
}

export function ItemCard({ item, onDelete }: ItemCardProps) {
    const [isDeleting, setIsDeleting] = useState(false);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const { mutate } = useSWRConfig();

    const formattedPrice = new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
    }).format(item.current_price);

    const formattedPreviousPrice = item.previous_price
        ? new Intl.NumberFormat('en-IN', {
            style: 'currency',
            currency: 'INR',
            minimumFractionDigits: 0,
            maximumFractionDigits: 2,
        }).format(item.previous_price)
        : null;

    // Calculate price change
    const priceChange = item.previous_price
        ? item.current_price - item.previous_price
        : null;
    const priceWentDown = priceChange !== null && priceChange < 0;
    const priceWentUp = priceChange !== null && priceChange > 0;

    // Fallback if Date is invalid
    const dateObj = new Date(item.last_checked);
    const lastCheckedDate = !isNaN(dateObj.getTime())
        ? dateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
        : 'Unknown';

    const handleDelete = async () => {
        if (!onDelete || isDeleting) return;

        if (!confirm('Are you sure you want to stop tracking this item?')) return;

        setIsDeleting(true);
        try {
            await onDelete();
        } catch (error) {
            console.error('Failed to delete:', error);
            alert('Failed to delete item. Please try again.');
        } finally {
            setIsDeleting(false);
        }
    };

    const handleRefresh = async () => {
        if (isRefreshing) return;
        setIsRefreshing(true);
        try {
            const res = await fetch(`/api/items/${item.id}/refresh`, { method: 'POST' });
            if (!res.ok) throw new Error('Failed to refresh');
            const data = await res.json();

            // Revalidate SWR data
            mutate('/api/items');
        } catch (error) {
            console.error('Refresh error', error);
            alert('Failed to refresh price.');
        } finally {
            setIsRefreshing(false);
        }
    };

    // Placeholder image if no image_url
    const imageUrl = item.image_url || '/placeholder-product.svg';

    return (
        <article className={styles.card}>
            <div className={styles.imageContainer}>
                {item.image_url ? (
                    <Image
                        src={item.image_url}
                        alt={item.name}
                        fill
                        className={styles.image}
                        sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                        unoptimized
                    />
                ) : (
                    <div className={styles.placeholderImage}>
                        <span>No Image</span>
                    </div>
                )}
                {onDelete && (
                    <button
                        onClick={handleDelete}
                        disabled={isDeleting}
                        className={styles.deleteButton}
                        aria-label="Delete item"
                    >
                        <Trash2 size={16} />
                    </button>
                )}
            </div>
            <div className={styles.content}>
                <h3 className={styles.title} title={item.name}>{item.name}</h3>

                <div className={styles.priceSection}>
                    <div className={`${styles.price} ${priceWentDown ? styles.priceDown : ''} ${priceWentUp ? styles.priceUp : ''}`}>
                        {formattedPrice}
                        {priceWentDown && <TrendingDown size={16} className={styles.trendIcon} />}
                        {priceWentUp && <TrendingUp size={16} className={styles.trendIcon} />}
                    </div>
                    <div className={styles.previousPriceContainer}>
                        <span className={styles.previousLabel}>Previous:</span>
                        <span className={styles.previousValue}>
                            {formattedPreviousPrice || '--'}
                        </span>
                    </div>
                </div>

                <div className={styles.footer}>
                    <div className={styles.lastChecked} title={`Last checked: ${item.last_checked}`}>
                        <button
                            onClick={handleRefresh}
                            className={`${styles.refreshButton} ${isRefreshing ? styles.spinning : ''}`}
                            disabled={isRefreshing}
                            aria-label="Refresh price"
                            title="Refresh price"
                        >
                            <RefreshCcw size={14} />
                        </button>
                        <span suppressHydrationWarning>{lastCheckedDate}</span>
                    </div>
                    <a href={item.url} target="_blank" rel="noopener noreferrer" className={styles.button}>
                        Visit <ExternalLink size={16} />
                    </a>
                </div>
            </div>
        </article>
    );
}
