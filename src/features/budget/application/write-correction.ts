import type { BudgetCommand, BudgetRefusal, BudgetWriteOutcome } from '@/features/budget/application/budget-command'
import type { CorrectionUndo } from '@/features/budget/application/budget-version'
import type { BudgetTransaction } from '@/features/budget/application/budget.repository'
import type { BudgetOperation, OperationCorrection } from '@/features/budget/domain/budget-records'

type CorrectionCommand = Extract<BudgetCommand, {
  action: 'correct-operation' | 'restore-correction' | 'create-savings-answer' | 'undo-savings-answer'
}>

const ALLOWED_TREATMENTS = {
  debit: new Set(['spending', 'own-account', 'savings', 'contribution-payment']),
  credit: new Set(['refund', 'own-account', 'savings', 'not-counted']),
}

/** @param params Validated correction action, shared transaction, and server dates.
 * @returns The saved and previous answer or a refusal.
 */
export async function writeCorrection(params: {
  command: CorrectionCommand
  tx: BudgetTransaction
  today: string
  now: Date
  undo: CorrectionUndo | null
}): Promise<BudgetWriteOutcome> {
  const { command, tx, today, now, undo } = params
  const id = command.action === 'restore-correction' ? command.record.transactionId : command.transactionId
  const operation = await tx.findOperation({ id, ignoreLinkFor: null })
  if (operation === null) {
    return { ok: false, code: 'OPERATION_NOT_FOUND' }
  }
  if (operation.status !== 'booked') {
    return { ok: false, code: 'OPERATION_PENDING' }
  }
  if (operation.linked) {
    return { ok: false, code: 'OPERATION_LINKED' }
  }
  if (operation.currency !== 'EUR') {
    return { ok: false, code: 'OPERATION_NON_EUR' }
  }
  if (command.action === 'restore-correction'
    && !matchesUndo({ undo, id, savingsId: null, previous: command.record })) {
    return { ok: false, code: 'INVALID_INPUT' }
  }
  if (command.action === 'undo-savings-answer'
    && !matchesUndo({ undo, id, savingsId: command.savingsId, previous: command.previous })) {
    return { ok: false, code: 'INVALID_INPUT' }
  }
  const previous = await tx.findCorrection(id)
  if (command.action === 'create-savings-answer') {
    if (operation.direction !== 'debit') {
      return { ok: false, code: 'OPERATION_WRONG_DIRECTION' }
    }
    const savings = await tx.saveSavings({ ...command.fields, balanceUpdatedOn: today, deletedAt: null })
    const record: OperationCorrection = { transactionId: id, treatment: 'savings', savingsAccountId: savings.id, answeredAt: now }
    await tx.saveCorrection(record)
    return { ok: true, previous: null, record: savings, previousCorrection: previous }
  }
  if (command.action === 'undo-savings-answer') {
    const savings = await tx.findSavings(command.savingsId)
    if (savings === null || savings.deletedAt !== null || previous?.savingsAccountId !== savings.id) {
      return { ok: false, code: 'SAVINGS_ACCOUNT_NOT_FOUND' }
    }
    if (command.previous?.savingsAccountId === savings.id || (command.previous !== null && command.previous.transactionId !== id)) {
      return { ok: false, code: 'INVALID_INPUT' }
    }
    const refusal = await validateCorrection({ tx, operation, now, correction: command.previous, restoring: true })
    if (refusal !== null) {
      return { ok: false, code: refusal }
    }
    await storeCorrection({ tx, id, record: command.previous })
    const record = await tx.saveSavings({ ...savings, deletedAt: now })
    return { ok: true, previous: savings, record, previousCorrection: previous }
  }
  const record = command.action === 'restore-correction' ? command.record
    : command.correction === null ? null : { ...command.correction, transactionId: id, answeredAt: now }
  const refusal = await validateCorrection({ tx, operation, now, correction: record, restoring: command.action === 'restore-correction' })
  if (refusal !== null) {
    return { ok: false, code: refusal }
  }
  await storeCorrection({ tx, id, record })
  return { ok: true, previous, record }
}

async function validateCorrection(params: {
  tx: BudgetTransaction
  operation: BudgetOperation
  correction: OperationCorrection | null
  now: Date
  restoring: boolean
}): Promise<BudgetRefusal | null> {
  const { tx, operation, correction } = params
  if (correction === null) {
    return null
  }
  if (correction.answeredAt > params.now) {
    return 'INVALID_INPUT'
  }
  if (!ALLOWED_TREATMENTS[operation.direction].has(correction.treatment)) {
    return 'OPERATION_WRONG_DIRECTION'
  }
  if (correction.savingsAccountId !== null) {
    const account = await tx.findSavings(correction.savingsAccountId)
    if (account === null || (!params.restoring && account.deletedAt !== null)) {
      return 'SAVINGS_ACCOUNT_NOT_FOUND'
    }
  }
  return null
}

async function storeCorrection(params: { tx: BudgetTransaction; id: string; record: OperationCorrection | null }) {
  if (params.record === null) {
    await params.tx.deleteCorrection(params.id)
  } else {
    await params.tx.saveCorrection(params.record)
  }
}

/** @param params Successful correction write and its original command.
 * @returns The exact inverse that can be used at the new revision.
 */
export function correctionUndoFor({ command, outcome }: {
  command: BudgetCommand; outcome: Extract<BudgetWriteOutcome, { ok: true }>
}): CorrectionUndo | undefined {
  if (command.action === 'create-savings-answer' && outcome.record && 'balanceUpdatedOn' in outcome.record) {
    return { transactionId: command.transactionId, savingsId: outcome.record.id,
      previous: serializeCorrection(outcome.previousCorrection ?? null) }
  }
  if (command.action === 'correct-operation' && outcome.previous && 'answeredAt' in outcome.previous) {
    return { transactionId: command.transactionId, savingsId: null, previous: serializeCorrection(outcome.previous) }
  }
  return undefined
}

function serializeCorrection(record: OperationCorrection | null): CorrectionUndo['previous'] {
  return record === null ? null : { ...record, answeredAt: record.answeredAt.toISOString() }
}

function matchesUndo({ undo, id, savingsId, previous }: {
  undo: CorrectionUndo | null; id: string; savingsId: string | null; previous: OperationCorrection | null
}): boolean {
  if (undo === null || undo.transactionId !== id || undo.savingsId !== savingsId) {
    return false
  }
  const saved = undo.previous
  if (previous === null || saved === null) {
    return previous === saved
  }
  return previous.transactionId === saved.transactionId && previous.treatment === saved.treatment
    && previous.savingsAccountId === saved.savingsAccountId && previous.answeredAt.toISOString() === saved.answeredAt
}
