import type { OperationCorrection } from '@/features/budget/domain/budget-records'
import type { BudgetCommand, BudgetWriteOutcome } from '@/features/budget/application/budget-command'

/** The state observed with a monthly snapshot. */
export type BudgetVersion = { month: string; revision: number }

/** A write and the snapshot it was based on. */
export type BudgetMutation = { command: BudgetCommand; expected: BudgetVersion; creationKey?: string }

/** The date and record necessary to reverse a carry. */
export type IncomeCarry = { id: string; expectedOn: string }

/** Prior answer that the latest revision is allowed to restore. */
export type CorrectionUndo = {
  transactionId: string
  savingsId: string | null
  previous: (Omit<OperationCorrection, 'answeredAt'> & { answeredAt: string }) | null
}

/** Committed results of creation requests, for response-loss retries. */
export type CreationReceipt = {
  key: string
  content: string
  outcome: Extract<BudgetWriteOutcome, { ok: true }>
  version: BudgetVersion
}

/** @param command A validated budget command.
 * @returns Whether repeating the command could create another record.
 */
export function isBudgetCreation(command: BudgetCommand): boolean {
  switch (command.action) {
    case 'create-savings-answer':
      return true
    case 'save-income':
    case 'save-charge':
    case 'save-savings':
      return command.id === undefined
    default:
      return false
  }
}
