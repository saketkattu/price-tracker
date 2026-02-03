import Link from 'next/link';
import { Tag } from 'lucide-react';
import styles from './Navbar.module.css';

export default function Navbar() {
    return (
        <nav className={styles.navbar}>
            <div className={styles.container}>
                <Link href="/" className={styles.brand}>
                    <Tag className={styles.icon} />
                    <span>PriceTracker</span>
                </Link>
            </div>
        </nav>
    );
}
