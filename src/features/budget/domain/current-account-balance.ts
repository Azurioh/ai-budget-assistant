import { shiftDay } from '@/features/budget/domain/budget-calendar'
import type { BudgetOperation } from '@/features/budget/domain/budget-records'

const LOOKBACK_DAYS = 30

/** @param params The saved balance, its Paris date and account operations.
 * @returns Adjusted cents, pending EUR operations and booked operations to check.
 */
export function calculateCurrentAccountBalance(params: {
  typedCents: number
  typedOn: string
  referenceSyncAt: Date
  operations: readonly BudgetOperation[]
}) {
  const { typedOn, referenceSyncAt, operations } = params
  const earliest = shiftDay({ date: typedOn, days: -LOOKBACK_DAYS })
  const pending = []
  const toCheck = []
  let displayedCents = params.typedCents
  for (const operation of operations) {
    if (operation.currency !== 'EUR') {
      continue
    }
    if (operation.status === 'pending') {
      pending.push(operation)
      continue
    }
    if (operation.firstSeenAt <= referenceSyncAt) {
      continue
    }
    const applied = operation.effectiveOn >= earliest
    if (applied) {
      displayedCents += operation.direction === 'credit' ? operation.amountCents : -operation.amountCents
    }
    if (operation.effectiveOn <= typedOn) {
      toCheck.push({ operation, applied })
    }
  }
  return { displayedCents, pending, toCheck }
}
