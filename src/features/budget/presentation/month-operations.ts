import { z } from 'zod'
import { nextMonth, shiftDay } from '@/features/budget/domain/budget-calendar'
import type { TreatedOperation } from '@/features/budget/domain/treat-operations'
import { typedUnsignedEuros } from '@/features/budget/presentation/typed-euros'

const PAGE_SIZE = 20
const FILTER_DATE = z.iso.date()

/** The four views of monthly operations. */
export type OperationKind = 'all' | 'spending' | 'income' | 'other'

/** Raw, local filter values, including values that are still being edited. */
export type OperationFilters = {
  name: string
  minimum: string
  maximum: string
  from: string
  to: string
  kind: OperationKind
}

/** The unfiltered view. */
export const EMPTY_OPERATION_FILTERS: Readonly<OperationFilters> = {
  name: '', minimum: '', maximum: '', from: '', to: '', kind: 'all',
}

type Bounds<T> = { from: T | null; to: T | null }
type FilterErrors = Partial<Record<'minimum' | 'maximum' | 'from' | 'to', string>>

/** @param params Local filters, requested page, and current-month operations.
 * @returns The valid bounds, matching count, and page grouped by the day used in the budget.
 */
export function monthOperations({ operations, today, month, page, filters }: {
  operations: readonly TreatedOperation[]
  today: string
  month: string
  page: number
  filters: OperationFilters
}) {
  const end = shiftDay({ date: nextMonth(month), days: -1 })
  const errors: FilterErrors = {}
  const prices = bounds({
    from: priceCents(filters.minimum), to: priceCents(filters.maximum),
    onInvalidFrom: () => { errors.minimum = 'Saisis un prix minimum en chiffres, par exemple 12,50.' },
    onInvalidTo: () => { errors.maximum = 'Saisis un prix maximum en chiffres, par exemple 12,50.' },
    onReversed: () => { errors.maximum = 'Le prix minimum dépasse le prix maximum.' },
  })
  const dates = bounds({
    from: withinMonth({ value: filters.from, month, end }), to: withinMonth({ value: filters.to, month, end }),
    onInvalidFrom: () => { errors.from = 'Choisis une date de début dans le mois.' },
    onInvalidTo: () => { errors.to = 'Choisis une date de fin dans le mois.' },
    onReversed: () => { errors.to = 'La date de début est après la date de fin.' },
  })
  const name = normalized(filters.name.trim())
  const entries = operations.map((operation) => ({
    operation,
    date: operation.direction === 'debit' && operation.effectiveOn > today ? today : operation.effectiveOn,
  })).filter(({ operation, date }) => matchesKind({ operation, kind: filters.kind })
    && normalized(operation.label ?? '').includes(name)
    && within({ value: date, range: dates })
    && within({ value: operation.amountCents, range: prices }))
    .toSorted((a, b) => b.date.localeCompare(a.date))

  const totals = new Map<string, number>()
  for (const { operation, date } of entries) {
    const cents = countsInSpending(operation) ? operation.amountCents : 0
    const signed = operation.treatment === 'refund' ? -cents : cents
    totals.set(date, (totals.get(date) ?? 0) + signed)
  }

  const pageCount = Math.max(1, Math.ceil(entries.length / PAGE_SIZE))
  const currentPage = Math.min(Math.max(page, 1), pageCount)
  const offset = (currentPage - 1) * PAGE_SIZE
  const days = new Map<string, TreatedOperation[]>()
  for (const { date, operation } of entries.slice(offset, offset + PAGE_SIZE)) {
    const day = days.get(date)
    if (day) {
      day.push(operation)
    } else {
      days.set(date, [operation])
    }
  }
  return {
    end, prices, dates, errors, count: entries.length, page: currentPage, pageCount,
    days: Array.from(days, ([date, rows]) => ({ date, rows, spendingCents: totals.get(date) ?? 0 })),
  }
}

function normalized(label: string) {
  return label.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
}

function countsInSpending(operation: TreatedOperation) {
  return operation.currency === 'EUR'
    && (operation.treatment === 'spending' || operation.treatment === 'awaiting-answer' || operation.treatment === 'refund')
}

function matchesKind({ operation, kind }: { operation: TreatedOperation; kind: OperationKind }) {
  switch (kind) {
    case 'spending':
      return operation.direction === 'debit' && countsInSpending(operation)
    case 'income':
      return operation.direction === 'credit'
    case 'other':
      return !countsInSpending(operation)
    default:
      return true
  }
}

function priceCents(value: string) {
  if (value.trim() === '') {
    return null
  }
  return typedUnsignedEuros.safeParse(value).data
}

function withinMonth({ value, month, end }: { value: string; month: string; end: string }) {
  if (value === '') {
    return null
  }
  return FILTER_DATE.safeParse(value).success && value >= month && value <= end ? value : undefined
}

function bounds<T extends string | number>({ from, to, onInvalidFrom, onInvalidTo, onReversed }: {
  from: T | null | undefined
  to: T | null | undefined
  onInvalidFrom: () => void
  onInvalidTo: () => void
  onReversed: () => void
}): Bounds<T> {
  if (from === undefined) {
    onInvalidFrom()
  }
  if (to === undefined) {
    onInvalidTo()
  }
  if (from != null && to != null && from > to) {
    onReversed()
    return { from: null, to: null }
  }
  return { from: from ?? null, to: to ?? null }
}

function within<T extends string | number>({ value, range }: { value: T; range: Bounds<T> }) {
  return (range.from === null || value >= range.from) && (range.to === null || value <= range.to)
}
