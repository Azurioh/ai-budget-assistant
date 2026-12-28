import { dateFromEpoch } from '@/shared/providers/real-date.provider'

const DAY_MS = 86_400_000
const MONTH_PREFIX_LENGTH = 7
const DAY_START = 8

/** @param date A civil ISO date.
 * @returns The first day of its month.
 */
export function monthOf(date: string): string {
  return `${date.slice(0, MONTH_PREFIX_LENGTH)}-01`
}

/** @param date A civil ISO date.
 * @returns Its day of the month.
 */
export function dayOf(date: string): number {
  return Number(date.slice(DAY_START))
}

/** @param params A civil ISO date and a signed number of calendar days.
 * @returns The shifted civil ISO date.
 */
export function shiftDay(params: { date: string; days: number }): string {
  return dateFromEpoch(Date.parse(params.date) + params.days * DAY_MS).toISOString().slice(0, 10)
}

/** @param params Two civil ISO dates.
 * @returns The absolute number of days separating them.
 */
export function daysApart(params: { first: string; second: string }): number {
  return Math.abs(Date.parse(params.first) - Date.parse(params.second)) / DAY_MS
}

/** @param date A civil ISO date in the month.
 * @returns The first day of the following month.
 */
export function nextMonth(date: string): string {
  const following = dateFromEpoch(Date.parse(monthOf(date)))
  following.setUTCMonth(following.getUTCMonth() + 1)
  return following.toISOString().slice(0, 10)
}

/** @param month The first day of the month.
 * @returns The number of days in the month.
 */
export function daysInMonth(month: string): number {
  return dayOf(shiftDay({ date: nextMonth(month), days: -1 }))
}

/** @param params The month and recurring charge day.
 * @returns The charge date, capped at the month's final day.
 */
export function chargeDate(params: { month: string; day: number }): string {
  const day = Math.min(daysInMonth(params.month), params.day)
  return params.month.slice(0, DAY_START) + String(day).padStart(2, '0')
}
