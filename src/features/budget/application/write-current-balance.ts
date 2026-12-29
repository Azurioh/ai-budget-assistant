import type { BudgetCommand, BudgetWriteOutcome } from '@/features/budget/application/budget-command'
import type { BudgetTransaction } from '@/features/budget/application/budget.repository'

type BalanceCommand = Extract<BudgetCommand, { action: `${string}-balance` }>

/** @param params Validated balance action, shared transaction, and server clock instant.
 * @returns The saved and previous balance or a refusal.
 */
export async function writeCurrentBalance(params: {
  command: BalanceCommand
  tx: BudgetTransaction
  now: Date
}): Promise<BudgetWriteOutcome> {
  const { command, tx, now } = params
  const accountId = command.action === 'restore-balance' ? command.record.accountId : command.accountId
  if (await tx.findCurrentAccount(accountId) === null) {
    return { ok: false, code: 'ACCOUNT_NOT_FOUND' }
  }
  const previous = await tx.findBalance(accountId)
  if (command.action === 'delete-balance') {
    await tx.deleteBalance(accountId)
    return { ok: true, previous, record: null }
  }
  const record = command.action === 'restore-balance' ? command.record : {
    accountId, balanceCents: command.balanceCents, typedAt: now, referenceSyncAt: command.referenceSyncAt,
  }
  if (record.typedAt > now || record.referenceSyncAt > record.typedAt
    || !await tx.hasSuccessfulSync({ accountId, finishedAt: record.referenceSyncAt })) {
    return { ok: false, code: 'SYNC_REFERENCE_INVALID' }
  }
  await tx.saveBalance(record)
  return { ok: true, previous, record }
}
