import { describe, expect, it } from 'vitest'
import { CREDIT, DEBIT, instant, NOW, TODAY } from '@/features/budget/domain/budget-fixtures'
import { calculateCurrentAccountBalance } from '@/features/budget/domain/current-account-balance'

const AFTER = instant('2026-10-14T13:02:00Z')
const PURCHASE = { ...DEBIT, firstSeenAt: AFTER }
const PENDING = { ...PURCHASE, id: 'pending', amountCents: 1_240, status: 'pending' } as const
const NEXT_DAY = { ...CREDIT, id: 'next-day', effectiveOn: '2026-10-15', amountCents: 20_000, firstSeenAt: AFTER }
const TYPED = { typedCents: 100_000, typedOn: TODAY, referenceSyncAt: NOW }

describe('current account balance', () => {
  it('reproduces the worked balance and keeps the reference from when the dialog opened', () => {
    expect(calculateCurrentAccountBalance({
      ...TYPED, operations: [PURCHASE, NEXT_DAY, PENDING, { ...PURCHASE, id: 'known', firstSeenAt: NOW }],
    })).toEqual({ displayedCents: 115_440, pending: [PENDING], toCheck: [{ operation: PURCHASE, applied: true }] })
  })

  it('handles pending becoming booked, late and older history, correction and a negative balance', () => {
    const lateCredit = { ...NEXT_DAY, id: 'late', effectiveOn: '2026-09-14', amountCents: 300, linked: true }
    const old = { ...PURCHASE, id: 'history', effectiveOn: '2026-09-13' }
    const bookedPending = { ...PENDING, id: 'new-booked', status: 'booked' } as const
    const operations = [lateCredit, old, bookedPending, { ...PURCHASE, id: 'foreign', currency: 'USD' }]
    expect(calculateCurrentAccountBalance({ ...TYPED, typedCents: -1_000, operations })).toEqual({
      displayedCents: -1_940, pending: [], toCheck: [
        { operation: lateCredit, applied: true }, { operation: old, applied: false }, { operation: bookedPending, applied: true },
      ],
    })
    expect(calculateCurrentAccountBalance({ ...TYPED, referenceSyncAt: AFTER, typedCents: -3_000, operations })).toEqual({
      displayedCents: -3_000, pending: [], toCheck: [],
    })
  })
})
