import type { BudgetCommand, BudgetWriteOutcome, BudgetWriteResult } from '@/features/budget/application/budget-command'
import { isBudgetCreation, type BudgetMutation } from '@/features/budget/application/budget-version'
import type { BudgetRepository, BudgetTransaction } from '@/features/budget/application/budget.repository'
import { writeCharge } from '@/features/budget/application/write-charge'
import { correctionUndoFor, writeCorrection } from '@/features/budget/application/write-correction'
import { writeCurrentBalance } from '@/features/budget/application/write-current-balance'
import { writeIncome } from '@/features/budget/application/write-income'
import { writeSavings } from '@/features/budget/application/write-savings'
import { monthOf } from '@/features/budget/domain/budget-calendar'
import type { DateProvider } from '@/shared/providers/date.provider'
import { parisDate } from '@/shared/providers/paris-date'

/** @param params Validated write action, repository, and server clock.
 * @returns Undo data or a safe refusal, with validation and writes in one transaction.
 */
export function writeBudget(params: { mutation: BudgetMutation; repository: BudgetRepository; clock: DateProvider }): Promise<BudgetWriteResult> {
  const { mutation: { command, expected, creationKey }, repository, clock } = params
  return repository.write(async (tx) => {
    const now = clock.now()
    const today = parisDate(now)
    const month = monthOf(today)
    if (isBudgetCreation(command) !== (creationKey !== undefined)) {
      return { ok: false, code: 'INVALID_INPUT' }
    }

    // An identical retry must work even when its original revision has expired.
    const content = creationKey === undefined ? null : creationContent({ command, month: expected.month })
    if (creationKey !== undefined && content !== null) {
      const existing = await tx.findCreation({ key: creationKey, content })
      if (existing === 'conflict') {
        return { ok: false, code: 'CREATION_KEY_REUSED' }
      }
      if (existing !== null) {
        return { ...existing.outcome, version: existing.version }
      }
    }

    const current = await tx.readRevision()
    if (expected.month !== month || expected.revision !== current.revision) {
      return { ok: false, code: 'STALE_BUDGET' }
    }
    const outcome = await applyCommand({ command, tx, now, today, current })
    if (!outcome.ok) {
      return outcome
    }
    const version = { month, revision: current.revision + 1 }
    const carry = command.action === 'report-income' && outcome.previous && 'source' in outcome.previous
      ? { id: outcome.previous.id, expectedOn: outcome.previous.expectedOn }
      : undefined
    const creation = creationKey !== undefined && content !== null ? { key: creationKey, content, outcome, version } : undefined
    await tx.appendRevision({ revision: version.revision, carry, creation, correctionUndo: correctionUndoFor({ command, outcome }) })
    return { ...outcome, version }
  })
}

async function applyCommand(params: {
  command: BudgetCommand; tx: BudgetTransaction; now: Date; today: string; current: Awaited<ReturnType<BudgetTransaction['readRevision']>>
}): Promise<BudgetWriteOutcome> {
  const { command, tx, now, today, current } = params
  switch (command.action) {
    case 'save-settings': {
      const previous = await tx.openMonth({ month: monthOf(today), now })
      const { activity, incomeTaxIncluded, plannedSavingsCents } = command
      const record = {
        ...previous,
        activity: activity ?? previous.activity,
        incomeTaxIncluded: incomeTaxIncluded ?? previous.incomeTaxIncluded,
        plannedSavingsCents: plannedSavingsCents ?? previous.plannedSavingsCents,
      }
      await tx.saveMonth(record)
      return { ok: true, previous, record }
    }
    case 'save-income':
    case 'restore-income':
    case 'delete-income':
    case 'report-income':
    case 'link-income':
    case 'unlink-income':
    case 'unlink-historical-income':
    case 'undo-report-income':
      return writeIncome({ command, tx, today, now, carry: current.carry })
    case 'save-charge':
    case 'restore-charge':
    case 'delete-charge':
    case 'link-charge':
    case 'unlink-charge':
      return writeCharge({ command, tx, today, now })
    case 'save-savings':
    case 'restore-savings':
    case 'delete-savings':
      return writeSavings({ command, tx, today, now })
    case 'correct-operation':
    case 'restore-correction':
    case 'create-savings-answer':
    case 'undo-savings-answer':
      return writeCorrection({ command, tx, today, now, undo: current.correctionUndo })
    case 'save-balance':
    case 'restore-balance':
    case 'delete-balance':
      return writeCurrentBalance({ command, tx, now })
  }
}

function creationContent({ command, month }: { command: BudgetCommand; month: string }): string {
  return JSON.stringify([month, command], (_, value: unknown) => {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      return value
    }
    return Object.fromEntries(Object.entries(value).toSorted(([first], [second]) => first.localeCompare(second)))
  })
}
