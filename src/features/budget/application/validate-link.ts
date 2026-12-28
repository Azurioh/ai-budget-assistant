import type { BudgetRefusal } from '@/features/budget/application/budget-command'
import type { BudgetTransaction } from '@/features/budget/application/budget.repository'
import { monthOf, shiftDay } from '@/features/budget/domain/budget-calendar'
import type { BudgetOperation } from '@/features/budget/domain/budget-records'
import { namesUrssaf } from '@/features/budget/domain/operation-label'
import type { AccountKind } from '@/shared/domain/account-kind'

const LINK_LOOKBACK_DAYS = 10
const MAX_TYPED_CENTS = 1_000_000_000

/** @param params The locked write transaction, target identity, and requested link.
 * @returns The bank row or a safe refusal without writing.
 */
export async function validateLink(params: {
  tx: BudgetTransaction
  transactionId: string
  target: { kind: 'income' | 'charge'; id: string }
  accountKind: AccountKind | null
  today: string
  checkWindow: boolean
}): Promise<{ ok: true; operation: BudgetOperation } | { ok: false; code: BudgetRefusal }> {
  const { tx, transactionId, target, accountKind, today, checkWindow } = params
  const operation = await tx.findOperation({ id: transactionId, ignoreLinkFor: target })
  if (operation === null) {
    return { ok: false, code: 'OPERATION_NOT_FOUND' }
  }
  if (operation.status !== 'booked') {
    return { ok: false, code: 'OPERATION_PENDING' }
  }
  if (operation.currency !== 'EUR') {
    return { ok: false, code: 'OPERATION_NON_EUR' }
  }
  if (operation.direction !== (target.kind === 'income' ? 'credit' : 'debit')) {
    return { ok: false, code: 'OPERATION_WRONG_DIRECTION' }
  }
  if (accountKind !== null && operation.accountKind !== accountKind) {
    return { ok: false, code: 'OPERATION_WRONG_ACCOUNT' }
  }
  if (operation.linked) {
    return { ok: false, code: 'OPERATION_ALREADY_LINKED' }
  }
  if (target.kind === 'charge') {
    const correction = await tx.findCorrection(operation.id)
    if (correction?.treatment === 'contribution-payment' || (correction === null && namesUrssaf(operation.label))) {
      return { ok: false, code: 'OPERATION_CONTRIBUTION_PAYMENT' }
    }
  }
  const earliest = shiftDay({ date: monthOf(today), days: -LINK_LOOKBACK_DAYS })
  if (checkWindow && (operation.effectiveOn < earliest || operation.effectiveOn > today)) {
    return { ok: false, code: 'OPERATION_OUTSIDE_WINDOW' }
  }
  if (operation.amountCents < 1 || operation.amountCents > MAX_TYPED_CENTS) {
    return { ok: false, code: 'AMOUNT_OUT_OF_RANGE' }
  }
  return { ok: true, operation }
}
