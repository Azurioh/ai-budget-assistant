import type { BudgetCommand, BudgetWriteResult } from '@/features/budget/application/budget-command'

/** @param params Successful account change and the command that produced it.
 * @returns The validated inverse action, if any.
 */
export function accountUndo({ result, command }: {
  result: Extract<BudgetWriteResult, { ok: true }>
  command: BudgetCommand
}): BudgetCommand | null {
  const { previous, record } = result
  if (command.action === 'create-savings-answer' && record && 'balanceUpdatedOn' in record) {
    return { action: 'undo-savings-answer', transactionId: command.transactionId, savingsId: record.id,
      previous: result.previousCorrection ?? null }
  }
  if (previous && 'transactionId' in previous && 'answeredAt' in previous) {
    return { action: 'restore-correction', record: previous }
  }
  if (previous && 'balanceUpdatedOn' in previous) {
    return { action: 'restore-savings', record: previous }
  }
  if (previous && 'referenceSyncAt' in previous) {
    return { action: 'restore-balance', record: previous }
  }
  if (record && 'balanceUpdatedOn' in record) {
    return { action: 'delete-savings', id: record.id }
  }
  if (command.action === 'save-balance') {
    return { action: 'delete-balance', accountId: command.accountId }
  }
  if (command.action === 'correct-operation' && command.correction !== null) {
    return { action: 'correct-operation', transactionId: command.transactionId, correction: null }
  }
  return null
}
