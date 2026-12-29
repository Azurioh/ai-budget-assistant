import type { BudgetCommand, BudgetWriteOutcome } from '@/features/budget/application/budget-command'
import type { BudgetTransaction } from '@/features/budget/application/budget.repository'

type SavingsCommand = Extract<BudgetCommand, { action: `${string}-savings` }>

/** @param params Validated savings action, transaction and server dates.
 * @returns The current and previous savings account, or a refusal.
 */
export async function writeSavings(params: {
  command: SavingsCommand
  tx: BudgetTransaction
  today: string
  now: Date
}): Promise<BudgetWriteOutcome> {
  const { command, tx, today, now } = params
  const id = command.action === 'restore-savings' ? command.record.id : command.id
  const previous = id === undefined ? null : await tx.findSavings(id)
  if (command.action === 'restore-savings') {
    return { ok: true, previous, record: await tx.saveSavings(command.record) }
  }
  if (id !== undefined && (previous === null || previous.deletedAt !== null)) {
    return { ok: false, code: 'SAVINGS_ACCOUNT_NOT_FOUND' }
  }
  if (command.action === 'delete-savings') {
    if (previous === null) {
      return { ok: false, code: 'SAVINGS_ACCOUNT_NOT_FOUND' }
    }
    return { ok: true, previous, record: await tx.saveSavings({ ...previous, deletedAt: now }) }
  }
  const balanceUpdatedOn = previous !== null && previous.balanceCents === command.fields.balanceCents
    ? previous.balanceUpdatedOn : today
  const record = await tx.saveSavings({ ...command.fields, id, balanceUpdatedOn, deletedAt: null })
  return { ok: true, previous, record }
}
