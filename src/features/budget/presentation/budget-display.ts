import type { readBudget } from '@/features/budget/application/read-budget'
import type { Income } from '@/features/budget/domain/budget-records'
import { formatFrenchMoney } from '@/shared/format/french-format'
import { dateFromIso } from '@/shared/providers/real-date.provider'

const FRENCH = 'fr-FR'
const CALENDAR = { timeZone: 'UTC' } as const
const MONTH_FORMAT = new Intl.DateTimeFormat(FRENCH, { ...CALENDAR, month: 'long', year: 'numeric' })
const MONTH_NAME_FORMAT = new Intl.DateTimeFormat(FRENCH, { ...CALENDAR, month: 'long' })
const DAY_FORMAT = new Intl.DateTimeFormat(FRENCH, { ...CALENDAR, day: 'numeric', month: 'long' })
const PERCENT_FORMAT = new Intl.NumberFormat(FRENCH, { style: 'percent', maximumFractionDigits: 2 })
const BASIS_POINTS = 10_000

/** A current month read by the application. */
export type BudgetDisplay = Awaited<ReturnType<typeof readBudget>>

/** @param cents The exact integer amount.
 * @returns French euros.
 */
export function euros(cents: number) {
  return formatFrenchMoney({ cents, currency: 'EUR' })
}

/** @param month The civil month.
 * @returns Its French month and year.
 */
export function monthLabel(month: string) {
  const text = MONTH_FORMAT.format(dateFromIso(month))
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** @param month The civil month.
 * @returns A French month name with its preposition.
 */
export function monthPhrase(month: string) {
  const name = MONTH_NAME_FORMAT.format(dateFromIso(month))
  return /^[ao]/.test(name) ? `d’${name}` : `de ${name}`
}

/** @param date The civil day.
 * @returns Its French day and month.
 */
export function dayLabel(date: string) {
  return DAY_FORMAT.formatToParts(dateFromIso(date))
    .map(({ type, value }) => type === 'day' && value === '1' ? '1er' : value).join('')
}

/** @param basisPoints The contribution rate.
 * @returns A localized percentage.
 */
export function rateLabel(basisPoints: number) {
  return PERCENT_FORMAT.format(basisPoints / BASIS_POINTS)
}

/** @param income The displayed income.
 * @returns Its received or expected date.
 */
export function incomeDate(income: Income) {
  return income.receivedOn === null
    ? `Attendu vers le ${dayLabel(income.expectedOn)}`
    : `Reçu le ${dayLabel(income.receivedOn)}`
}

/** @param calculation The server totals.
 * @returns The sure-income summary.
 */
export function sureIncomeNote(calculation: BudgetDisplay['calculation']) {
  if (calculation.sureCents === 0) {
    return 'aucun revenu sûr saisi'
  }
  return calculation.unreceivedSureCents > 0
    ? `dont ${euros(calculation.unreceivedSureCents)} pas encore reçus`
    : 'tous reçus'
}

/** @param calculation The server totals.
 * @returns The daily allowance or a budget message.
 */
export function dailyNote(calculation: BudgetDisplay['calculation']) {
  if (calculation.remainingCents < 0) {
    return 'Tes revenus sûrs ne couvrent pas tout ce qui est réservé.'
  }
  if (calculation.daysLeft === 1) {
    return `Dernier jour du mois, environ ${calculation.dailyEuros} € pour aujourd’hui.`
  }
  if (calculation.remainingCents === 0) {
    return 'Il ne reste rien à dépenser ce mois-ci.'
  }
  return `Environ ${calculation.dailyEuros} € par jour jusqu’à la fin du mois.`
}

/** @param count Number of bank operations.
 * @returns A French count with the correct plural.
 */
export function operationCountLabel(count: number) {
  return `${count} ${count === 1 ? 'opération' : 'opérations'}`
}
