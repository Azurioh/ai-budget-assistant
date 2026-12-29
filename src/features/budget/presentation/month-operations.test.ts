import { expect, it } from 'vitest'
import { DEBIT, SETTINGS, TODAY } from '@/features/budget/domain/budget-fixtures'
import type { TreatedOperation } from '@/features/budget/domain/treat-operations'
import { EMPTY_OPERATION_FILTERS, monthOperations, type OperationFilters } from '@/features/budget/presentation/month-operations'

const EXPENSE = { ...DEBIT, treatment: 'spending', correction: null } satisfies TreatedOperation
const FUTURE = '2026-10-19'
const YESTERDAY = '2026-10-13'
const REFUND = { ...EXPENSE, id: 'refund', amountCents: 500, treatment: 'refund', direction: 'credit' } satisfies TreatedOperation
const EXTRA: TreatedOperation[] = [
  { ...EXPENSE, id: 'price-match', label: 'CAFÉ Étoilé', effectiveOn: FUTURE, amountCents: 1_250 },
  { ...EXPENSE, id: 'old', label: 'Café Étoilé', effectiveOn: YESTERDAY, amountCents: 1_250 },
  { ...EXPENSE, id: 'foreign', amountCents: 9_999, currency: 'USD' },
  { ...EXPENSE, id: 'transfer', treatment: 'awaiting-answer', amountCents: 1_000 },
  { ...EXPENSE, id: 'credit', amountCents: 800, treatment: 'not-counted', direction: 'credit' },
  REFUND,
]

function filtered(filters: Partial<OperationFilters>) {
  return monthOperations({
    operations: EXTRA, today: TODAY, month: SETTINGS.month, page: 1, filters: { ...EMPTY_OPERATION_FILTERS, ...filters },
  })
}

it('uses the budget day for future debits, preserving the original bank date and netting refunds', () => {
  const { days } = filtered({})
  expect(days.map(({ date, spendingCents }) => [date, spendingCents])).toEqual([[TODAY, 1_750], [YESTERDAY, 1_250]])
  expect(days[0].rows[0].effectiveOn).toBe(FUTURE)
  expect(filtered({ name: 'cafe' }).days.map(({ spendingCents }) => spendingCents)).toEqual([1_250, 1_250])
  expect(filtered({ kind: 'income' }).days[0].spendingCents).toBe(-500)
})

it('combines case and accent insensitive name, numeric range, date and kind filters', () => {
  const result = filtered({ name: '  cAfe ETÖILE ', minimum: '12,50', maximum: '12.50', from: TODAY, to: TODAY, kind: 'spending' })
  expect(result.count).toBe(1)
  expect(result.days[0].rows.map(({ id }) => id)).toEqual(['price-match'])
  expect(filtered({ kind: 'income' }).count).toBe(2)
  expect(filtered({ kind: 'other' }).count).toBe(2)
})

it('ignores malformed bounds and reversed pairs while keeping unrelated valid filters', () => {
  const badMinimum = filtered({ minimum: '12 quoi', maximum: '10' })
  expect(badMinimum.errors.minimum).toBeDefined()
  expect(badMinimum.count).toBe(3)
  const reversedPrices = filtered({ minimum: '20', maximum: '10', from: TODAY, kind: 'spending' })
  expect(reversedPrices.errors.maximum).toBeDefined()
  expect(reversedPrices.count).toBe(2)
  const reversedDates = filtered({ from: TODAY, to: YESTERDAY, name: 'cafe' })
  expect(reversedDates.errors.to).toBeDefined()
  expect(reversedDates.count).toBe(2)
  const outside = filtered({ from: '2026-11-01', to: YESTERDAY, name: 'cafe' })
  expect(outside.errors.from).toBeDefined()
  expect(outside.count).toBe(1)
  expect(filtered({ from: '2026-10-1' }).errors.from).toBeDefined()
})

it('allows filters up to the maximum supported bank amount', () => {
  const result = filtered({ minimum: '90071992547409,91' })
  expect(result.prices.from).toBe(Number.MAX_SAFE_INTEGER)
  expect(result.count).toBe(0)
  expect(filtered({ minimum: '90071992547409,92' }).errors.minimum).toBeDefined()
})

it('keeps the filtered day total across a split and clamps a removed last page', () => {
  const rows = Array.from({ length: 41 }, (_, index) => ({ ...EXPENSE, id: String(index), amountCents: 100 }))
  const params = { today: TODAY, month: SETTINGS.month, filters: EMPTY_OPERATION_FILTERS }
  const first = monthOperations({ ...params, operations: rows, page: 1 })
  const second = monthOperations({ ...params, operations: rows, page: 2 })
  const last = monthOperations({ ...params, operations: rows.slice(0, -1), page: 3 })
  expect(first.days[0]).toMatchObject({ date: TODAY, spendingCents: 4_100 })
  expect(second.days[0]).toMatchObject({ date: TODAY, spendingCents: 4_100 })
  expect([first.days[0].rows.length, second.days[0].rows.length, last.days[0].rows.length]).toEqual([20, 20, 20])
  expect(last.page).toBe(2)
})
