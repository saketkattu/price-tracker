import { Resend } from 'resend'

const resend = new Resend(process.env.RESEND_API_KEY)

interface PriceAlertParams {
  to: string
  productName: string
  oldPrice: number
  newPrice: number
  url: string
  imageUrl?: string | null
  currency?: string
}

const CURRENCY_LOCALE_MAP: Record<string, string> = {
  INR: 'en-IN',
  USD: 'en-US',
  EUR: 'de-DE',
  GBP: 'en-GB',
  JPY: 'ja-JP',
}

/**
 * Format price for display with correct currency symbol and locale
 */
function formatPrice(price: number, currency: string = 'INR'): string {
  const locale = CURRENCY_LOCALE_MAP[currency] || 'en-US'
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(price)
}

/**
 * Determine if price went up or down
 */
function getPriceDirection(oldPrice: number, newPrice: number): 'up' | 'down' {
  return newPrice > oldPrice ? 'up' : 'down'
}

/**
 * Send price change notification email
 */
export async function sendPriceAlert({
  to,
  productName,
  oldPrice,
  newPrice,
  url,
  imageUrl,
  currency = 'INR',
}: PriceAlertParams) {
  const direction = getPriceDirection(oldPrice, newPrice)
  const priceDiff = Math.abs(newPrice - oldPrice)
  const percentChange = ((priceDiff / oldPrice) * 100).toFixed(1)

  const subject =
    direction === 'down'
      ? `🎉 Price Drop Alert: ${productName}`
      : `📈 Price Increase: ${productName}`

  const htmlContent = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
      </head>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
        <div style="background: linear-gradient(135deg, ${direction === 'down' ? '#10b981' : '#f59e0b'} 0%, ${direction === 'down' ? '#059669' : '#d97706'} 100%); color: white; padding: 30px; border-radius: 12px 12px 0 0; text-align: center;">
          <h1 style="margin: 0; font-size: 24px;">
            ${direction === 'down' ? '🎉 Price Dropped!' : '📈 Price Changed'}
          </h1>
        </div>

        <div style="background: #f9fafb; padding: 30px; border: 1px solid #e5e7eb; border-top: none;">
          ${imageUrl ? `
            <div style="text-align: center; margin-bottom: 20px;">
              <img src="${imageUrl}" alt="${productName}" style="max-width: 200px; max-height: 200px; border-radius: 8px; object-fit: contain;">
            </div>
          ` : ''}

          <h2 style="margin: 0 0 20px; font-size: 18px; color: #1f2937;">
            ${productName}
          </h2>

          <div style="display: flex; justify-content: space-between; margin-bottom: 20px;">
            <div style="text-align: center; padding: 15px; background: white; border-radius: 8px; flex: 1; margin-right: 10px;">
              <div style="font-size: 12px; color: #6b7280; margin-bottom: 5px;">Previous Price</div>
              <div style="font-size: 20px; font-weight: 600; color: #6b7280; text-decoration: line-through;">
                ${formatPrice(oldPrice, currency)}
              </div>
            </div>
            <div style="text-align: center; padding: 15px; background: white; border-radius: 8px; flex: 1;">
              <div style="font-size: 12px; color: #6b7280; margin-bottom: 5px;">New Price</div>
              <div style="font-size: 20px; font-weight: 600; color: ${direction === 'down' ? '#10b981' : '#f59e0b'};">
                ${formatPrice(newPrice, currency)}
              </div>
            </div>
          </div>

          <div style="text-align: center; padding: 15px; background: ${direction === 'down' ? '#d1fae5' : '#fef3c7'}; border-radius: 8px; margin-bottom: 20px;">
            <span style="font-size: 16px; font-weight: 600; color: ${direction === 'down' ? '#059669' : '#d97706'};">
              ${direction === 'down' ? '↓' : '↑'} ${formatPrice(priceDiff, currency)} (${percentChange}%)
            </span>
          </div>

          <a href="${url}" style="display: block; text-align: center; background: #2563eb; color: white; padding: 14px 24px; text-decoration: none; border-radius: 8px; font-weight: 600;">
            View Product →
          </a>
        </div>

        <div style="text-align: center; padding: 20px; color: #9ca3af; font-size: 12px;">
          <p>You're receiving this because you're tracking this item on Price Tracker.</p>
          <p>© ${new Date().getFullYear()} Price Tracker</p>
        </div>
      </body>
    </html>
  `

  const textContent = `
Price Alert: ${productName}

The price has ${direction === 'down' ? 'dropped' : 'increased'}!

Previous Price: ${formatPrice(oldPrice, currency)}
New Price: ${formatPrice(newPrice, currency)}
Change: ${direction === 'down' ? '-' : '+'}${formatPrice(priceDiff, currency)} (${percentChange}%)

View Product: ${url}

---
You're receiving this because you're tracking this item on Price Tracker.
  `.trim()

  try {
    const { error } = await resend.emails.send({
      from: process.env.RESEND_EMAIL_FROM || 'Price Tracker <onboarding@resend.dev>',
      to: [to],
      subject,
      html: htmlContent,
      text: textContent,
    })

    if (error) {
      console.error('Resend error:', error)
      throw error
    }

    return { success: true }
  } catch (error) {
    console.error('Failed to send email:', error)
    throw error
  }
}
