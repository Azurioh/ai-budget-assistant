import { expect, it } from 'vitest'
import { nextParisDay } from '@/shared/providers/paris-date'
import { dateFromIso } from '@/shared/providers/real-date.provider'

it.each([
  ['2026-03-28T23:00:00Z', '2026-03-29T22:00:00Z'],
  ['2026-10-24T22:00:00Z', '2026-10-25T23:00:00Z'],
  ['2026-12-31T22:59:59Z', '2026-12-31T23:00:00Z'],
])('schedules the next Paris midnight after %s', (instant, expected) => {
  expect(nextParisDay(dateFromIso(instant))).toBe(+dateFromIso(expected))
})
