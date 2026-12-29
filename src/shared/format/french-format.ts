const FRENCH = 'fr-FR'
const CENTS_PER_UNIT = 100n
const CENT_DIGITS = 2
const DAY_FORMAT = new Intl.DateTimeFormat(FRENCH, { dateStyle: 'medium', timeZone: 'UTC' })

/** Formats a calendar day based on its UTC representation.
 * @param date The day to display.
 * @returns A French calendar date.
 */
export function formatFrenchDay(date: Date): string {
  return DAY_FORMAT.format(date)
}

/** Formats normalized cents without rounding large amounts through a floating-point conversion.
 * @param amount The amount in cents and its ISO currency code.
 * @returns A French currency amount, with a minus sign for negative amounts.
 */
export function formatFrenchMoney(amount: { cents: number; currency: string }): string {
  const format = new Intl.NumberFormat(FRENCH, {
    style: 'currency',
    currency: amount.currency,
    minimumFractionDigits: CENT_DIGITS,
    maximumFractionDigits: CENT_DIGITS,
  })
  const cents = BigInt(Math.abs(amount.cents))
  const fraction = String(cents % CENTS_PER_UNIT).padStart(CENT_DIGITS, '0')
  const parts = format.formatToParts(cents / CENTS_PER_UNIT)
  const value = parts.map((part) => part.type === 'fraction' ? fraction : part.value).join('')
  return amount.cents < 0 ? `−${value}` : value
}
