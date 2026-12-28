import type { DashboardAccount, DashboardTransaction } from '@/features/bank-sync/application/ports/bank-dashboard.repository'
import { formatFrenchDay, formatFrenchMoney } from '@/shared/format/french-format'

/** Text shown for banking information that is not available yet. */
export const BANK_UNKNOWN = 'Pas encore connu'

/** @param date A bank date projected in UTC.
 * @returns A consistent calendar date or an unknown value.
 */
export function bankDate(date: Date | null | undefined): string {
  return date ? formatFrenchDay(date) : BANK_UNKNOWN
}

/** @param account The account's kind and masked identifier.
 * @returns A label for the card or transaction filter.
 */
export function bankAccountName(account: DashboardAccount): string {
  const kind = account.kind === 'personal' ? 'Compte personnel' : 'Compte professionnel'
  return account.ibanLast4 ? `${kind} · •••• ${account.ibanLast4}` : kind
}

/** @param transaction The normalized amount, direction and currency.
 * @returns A signed amount with exact cents and its currency.
 */
export function bankAmount(transaction: DashboardTransaction): string {
  const sign = transaction.direction === 'debit' ? '−' : '+'
  const value = formatFrenchMoney({ cents: Math.abs(transaction.amountCents), currency: transaction.currency })
  return `${sign}${value}`
}
