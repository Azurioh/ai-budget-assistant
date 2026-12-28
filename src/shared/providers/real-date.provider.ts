import type { DateProvider } from '@/shared/providers/date.provider'

/** Supplies system time and a monotonic clock. */
export const realDateProvider: DateProvider = {
  now: () => new Date(),
  monotonicMs: () => performance.now(),
}

/**
 * Converts a validated ISO date or timestamp into a Date.
 * @param value Validated ISO 8601 date or timestamp.
 * @returns The corresponding UTC instant.
 */
export function dateFromIso(value: string): Date {
  return new Date(value)
}

/**
 * @param milliseconds The time in milliseconds since the Unix epoch.
 * @returns The corresponding instant.
 */
export function dateFromEpoch(milliseconds: number): Date {
  return new Date(milliseconds)
}
