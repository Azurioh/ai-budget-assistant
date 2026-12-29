import { expect, it } from 'vitest'
import { formatFrenchDay, formatFrenchMoney } from '@/shared/format/french-format'

it('formats French currency with grouping and preserves exact cents', () => {
  expect(formatFrenchMoney({ cents: 123_456, currency: 'EUR' })).toBe('1\u202f234,56\u00a0€')
  expect(formatFrenchMoney({ cents: -9_007_199_254_740_991, currency: 'EUR' }))
    .toBe('−90\u202f071\u202f992\u202f547\u202f409,91\u00a0€')
  expect(formatFrenchMoney({ cents: 200, currency: 'USD' })).toBe('2,00\u00a0$US')
})

it('preserves the UTC booking day in French', () => {
  expect(formatFrenchDay(new Date('2026-03-10T23:59:59Z'))).toBe('10 mars 2026')
})
