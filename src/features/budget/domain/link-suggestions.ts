import { chargeDate, daysApart } from '@/features/budget/domain/budget-calendar'
import type { FixedCharge, Income } from '@/features/budget/domain/budget-records'
import type { TreatedOperation } from '@/features/budget/domain/treat-operations'

const INCOME_WINDOW = 10
const CHARGE_WINDOW = 5

/** A proposed link between one typed item and one bank operation. */
export interface LinkSuggestion {
  kind: 'income' | 'charge'
  recordId: string
  transactionId: string
}

/** @param params Unlinked eligible records and all treated operations.
 * @returns Nearest one-to-one matches with stable id tie breaks.
 */
export function suggestLinks(params: {
  incomes: readonly Income[]
  charges: readonly FixedCharge[]
  operations: readonly TreatedOperation[]
}): LinkSuggestion[] {
  const candidates: (LinkSuggestion & { distance: number })[] = []
  const credits = new Map<number, TreatedOperation[]>()
  const debits = new Map<number, TreatedOperation[]>()
  for (const operation of params.operations) {
    if (!isSuggestible(operation)) {
      continue
    }
    const byAmount = operation.direction === 'credit' ? credits : debits
    const sameAmount = byAmount.get(operation.amountCents) ?? []
    sameAmount.push(operation)
    byAmount.set(operation.amountCents, sameAmount)
  }
  for (const income of params.incomes) {
    if (income.transactionId !== null) {
      continue
    }
    for (const credit of credits.get(income.amountCents) ?? []) {
      const distance = daysApart({ first: credit.effectiveOn, second: income.expectedOn })
      if (credit.accountKind === income.accountKind && distance <= INCOME_WINDOW) {
        candidates.push({ kind: 'income', recordId: income.id, transactionId: credit.id, distance })
      }
    }
  }
  for (const charge of params.charges) {
    if (charge.transactionId !== null) {
      continue
    }
    const date = chargeDate(charge)
    for (const debit of debits.get(charge.amountCents) ?? []) {
      const distance = daysApart({ first: debit.effectiveOn, second: date })
      if (distance <= CHARGE_WINDOW) {
        candidates.push({ kind: 'charge', recordId: charge.id, transactionId: debit.id, distance })
      }
    }
  }
  candidates.sort((a, b) => a.distance - b.distance || a.recordId.localeCompare(b.recordId)
    || a.transactionId.localeCompare(b.transactionId))
  const usedOperations = new Set<string>()
  const usedRecords = new Set<string>()
  const suggestions: LinkSuggestion[] = []
  for (const { kind, recordId, transactionId } of candidates) {
    const record = `${kind}:${recordId}`
    if (!usedOperations.has(transactionId) && !usedRecords.has(record)) {
      usedOperations.add(transactionId)
      usedRecords.add(record)
      suggestions.push({ kind, recordId, transactionId })
    }
  }
  return suggestions
}

function isSuggestible(operation: TreatedOperation): boolean {
  return operation.status === 'booked' && operation.currency === 'EUR' && operation.correction === null
    && operation.treatment !== 'linked' && operation.treatment !== 'contribution-payment'
    && operation.treatment !== 'internal-transfer'
}
