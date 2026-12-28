import type { DashboardAccount, DashboardTransaction } from '@/features/bank-sync/application/ports/bank-dashboard.repository'

const DATE_FORMAT = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' })
const CENTS_PER_UNIT = 100
const TWO_DECIMALS = 2

/** @param date A bank date projected in UTC.
 * @returns A consistent calendar date or an unknown value.
 */
export function bankDate(date: Date | null | undefined): string {
  return date ? DATE_FORMAT.format(date) : 'Not known yet'
}

/** @param account The account's kind and masked identifier.
 * @returns A label for the card or transaction filter.
 */
export function bankAccountName(account: DashboardAccount): string {
  const kind = account.kind === 'personal' ? 'Personal account' : 'Professional account'
  return account.ibanLast4 ? `${kind} · •••• ${account.ibanLast4}` : kind
}

/** @param transaction The normalized amount, direction and currency.
 * @returns A signed amount with exact cents and its currency.
 */
export function bankAmount(transaction: DashboardTransaction): string {
  const sign = transaction.direction === 'debit' ? '−' : '+'
  const cents = BigInt(Math.abs(transaction.amountCents))
  const units = cents / BigInt(CENTS_PER_UNIT)
  const decimal = String(cents % BigInt(CENTS_PER_UNIT)).padStart(TWO_DECIMALS, '0')
  return `${sign}${units}.${decimal} ${transaction.currency}`
}
