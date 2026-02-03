'use client';

import { useState } from 'react';
import { Plus, X, Loader2 } from 'lucide-react';
import styles from './AddItemModal.module.css';

interface AddItemModalProps {
    onAdd?: (url: string) => Promise<void>;
}

export function AddItemModal({ onAdd }: AddItemModalProps) {
    const [isOpen, setIsOpen] = useState(false);
    const [url, setUrl] = useState('');
    const [isLoading, setIsLoading] = useState(false);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!url) return;

        setIsLoading(true);
        // Simulate API call
        try {
            if (onAdd) {
                await onAdd(url);
            } else {
                await new Promise(resolve => setTimeout(resolve, 2000));
            }
            setIsOpen(false);
            setUrl('');
        } catch (error) {
            console.error("Failed to add item", error);
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <>
            <button
                className={styles.fab}
                onClick={() => setIsOpen(true)}
                aria-label="Add Item"
            >
                <Plus size={24} />
            </button>

            {isOpen && (
                <div className={styles.overlay}>
                    <div className={styles.modal}>
                        <div className={styles.header}>
                            <h2 className={styles.title}>Track New Item</h2>
                            <button
                                onClick={() => setIsOpen(false)}
                                className={styles.closeButton}
                                aria-label="Close"
                            >
                                <X size={20} />
                            </button>
                        </div>

                        <form onSubmit={handleSubmit} className={styles.form}>
                            <div className={styles.inputGroup}>
                                <label htmlFor="url" className={styles.label}>Product URL</label>
                                <input
                                    id="url"
                                    type="url"
                                    placeholder="https://amazon.com/..."
                                    className={styles.input}
                                    value={url}
                                    onChange={(e) => setUrl(e.target.value)}
                                    required
                                />
                            </div>

                            <button
                                type="submit"
                                className={styles.submitButton}
                                disabled={isLoading}
                            >
                                {isLoading ? (
                                    <>
                                        <Loader2 size={18} className={styles.spinner} />
                                        Scraping product details...
                                    </>
                                ) : (
                                    'Start Tracking'
                                )}
                            </button>
                        </form>
                    </div>
                </div>
            )}
        </>
    );
}
