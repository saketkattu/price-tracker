export interface Item {
    id: string;
    name: string;
    price: number;
    image_url: string;
    url: string;
    last_checked: string;
}

export const MOCK_ITEMS: Item[] = [
    {
        id: '1',
        name: 'Sony WH-1000XM5 Wireless Noise Cancelling Headphones',
        price: 349.99,
        image_url: 'https://images.unsplash.com/photo-1618366712010-f4ae9c647dcb?w=800&q=80',
        url: 'https://example.com/sony-headphones',
        last_checked: new Date().toISOString(),
    },
    {
        id: '2',
        name: 'MacBook Air M2',
        price: 1099.00,
        image_url: 'https://images.unsplash.com/photo-1611186871348-b1ce696e52c9?w=800&q=80',
        url: 'https://example.com/macbook-air',
        last_checked: new Date().toISOString(),
    },
    {
        id: '3',
        name: 'Mechanical Keyboard Keychron K2',
        price: 79.99,
        image_url: 'https://images.unsplash.com/photo-1595225476474-87563907a212?w=800&q=80',
        url: 'https://example.com/keyboard',
        last_checked: new Date().toISOString(),
    }
];

export async function fetchItems(): Promise<Item[]> {
    // Simulate network delay
    await new Promise(resolve => setTimeout(resolve, 1000));
    return MOCK_ITEMS;
}
