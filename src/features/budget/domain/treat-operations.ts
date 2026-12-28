import { monthOf, shiftDay } from '@/features/budget/domain/budget-calendar'
import type { BudgetOperation, OperationCorrection, SavingsAccount } from '@/features/budget/domain/budget-records'
import { isCardPayment, looksLikeTransfer, namesUrssaf } from '@/features/budget/domain/operation-label'

const PAIR_DAYS = 3

/** A displayed operation with the treatment selected by the ordered rules. */
export interface TreatedOperation extends BudgetOperation {
  treatment: OperationCorrection['treatment'] | 'linked' | 'internal-transfer' | 'awaiting-answer'
  correction: OperationCorrection | null
}

/** @param params Operations across month boundaries, owner corrections and savings accounts.
 * @returns Operations with one treatment each, retaining input order.
 */
export function treatOperations(params: {
  operations: readonly BudgetOperation[]
  corrections: readonly OperationCorrection[]
  savings: readonly SavingsAccount[]
}): TreatedOperation[] {
  const corrections = new Map(params.corrections.map((answer) => [answer.transactionId, answer]))
  const candidates = params.operations.filter((operation) => canPair({ operation, corrections }))
  const paired = pairTransfers(candidates)
  return params.operations.map((operation) => {
    const correction = corrections.get(operation.id) ?? null
    const treatment = chooseTreatment({ operation, correction, paired, savings: params.savings })
    return { ...operation, treatment, correction }
  })
}

function canPair(params: { operation: BudgetOperation; corrections: ReadonlyMap<string, OperationCorrection> }): boolean {
  const { operation, corrections } = params
  return !operation.linked && !corrections.has(operation.id) && operation.currency === 'EUR'
    && !isCardPayment(operation.label) && !(operation.direction === 'debit' && namesUrssaf(operation.label))
}

function chooseTreatment(params: {
  operation: BudgetOperation
  correction: OperationCorrection | null
  paired: ReadonlySet<string>
  savings: readonly SavingsAccount[]
}): TreatedOperation['treatment'] {
  const { operation, correction, paired, savings } = params
  if (operation.linked) {
    return 'linked'
  }
  if (correction !== null) {
    return correction.treatment
  }
  if (operation.direction === 'debit' && namesUrssaf(operation.label)) {
    return 'contribution-payment'
  }
  if (paired.has(operation.id)) {
    return 'internal-transfer'
  }
  if (operation.direction === 'credit') {
    return 'not-counted'
  }
  if (operation.currency === 'EUR' && operation.status === 'booked' && looksLikeTransfer({ label: operation.label, savings })) {
    return 'awaiting-answer'
  }
  return 'spending'
}

function pairTransfers(operations: readonly BudgetOperation[]): Set<string> {
  const credits = new Map<string, BudgetOperation[]>()
  const debits = []
  for (const operation of operations) {
    if (operation.direction === 'debit') {
      debits.push(operation)
      continue
    }
    const key = `${operation.amountCents}:${operation.effectiveOn}`
    const bucket = credits.get(key) ?? []
    bucket.push(operation)
    credits.set(key, bucket)
  }
  debits.sort((a, b) => a.id.localeCompare(b.id))
  for (const bucket of credits.values()) {
    bucket.sort((a, b) => a.id.localeCompare(b.id))
  }
  const paired = new Set<string>()
  for (let distance = 0; distance <= PAIR_DAYS; distance++) {
    for (const debit of debits) {
      if (paired.has(debit.id)) {
        continue
      }
      const credit = findPartner({ debit, distance, credits, paired })
      if (credit !== undefined) {
        paired.add(debit.id)
        paired.add(credit.id)
      }
    }
  }
  return paired
}

function findPartner(params: {
  debit: BudgetOperation
  distance: number
  credits: ReadonlyMap<string, BudgetOperation[]>
  paired: ReadonlySet<string>
}): BudgetOperation | undefined {
  const { debit, distance, credits, paired } = params
  const dates = distance === 0 ? [debit.effectiveOn] : [
    shiftDay({ date: debit.effectiveOn, days: -distance }),
    shiftDay({ date: debit.effectiveOn, days: distance }),
  ]
  const candidates = []
  for (const date of dates) {
    const credit = credits.get(`${debit.amountCents}:${date}`)
      ?.find((operation) => operation.accountId !== debit.accountId && !paired.has(operation.id))
    if (credit !== undefined) {
      candidates.push(credit)
    }
  }
  return candidates.toSorted((a, b) => a.id.localeCompare(b.id))[0]
}

/** @param params Operation and the current Paris month and day.
 * @returns Whether the operation affects the month so far, including pending debit holds.
 */
export function isMonthlyOperation({ operation, month, today }: {
  operation: BudgetOperation; month: string; today: string
}): boolean {
  return monthOf(operation.effectiveOn) === month && (operation.effectiveOn <= today
    || (operation.status === 'pending' && operation.direction === 'debit'))
}
