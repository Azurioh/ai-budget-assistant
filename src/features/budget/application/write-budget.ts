import type { BudgetCommand, BudgetWriteResult } from '@/features/budget/application/budget-command'
import type { BudgetRepository } from '@/features/budget/application/budget.repository'
import { writeCharge } from '@/features/budget/application/write-charge'
import { writeCorrection } from '@/features/budget/application/write-correction'
import { writeCurrentBalance } from '@/features/budget/application/write-current-balance'
import { writeIncome } from '@/features/budget/application/write-income'
import { writeSavings } from '@/features/budget/application/write-savings'
import { monthOf } from '@/features/budget/domain/budget-calendar'
import type { DateProvider } from '@/shared/providers/date.provider'
import { parisDate } from '@/shared/providers/paris-date'

/** @param params Validated write action, repository, and server clock.
 * @returns Undo data or a safe refusal, with validation and writes in one transaction.
 */
export function writeBudget(params: { command: BudgetCommand; repository: BudgetRepository; clock: DateProvider }): Promise<BudgetWriteResult> {
  const { command, repository, clock } = params
  const now = clock.now()
  const today = parisDate(now)
  return repository.write(async (tx) => {
    switch (command.action) {
      case 'save-settings': {
        const previous = await tx.openMonth({ month: monthOf(today), now })
        const { activity, incomeTaxIncluded, plannedSavingsCents } = command
        const record = { ...previous, activity, incomeTaxIncluded, plannedSavingsCents }
        await tx.saveMonth(record)
        return { ok: true, previous, record }
      }
      case 'save-income':
      case 'restore-income':
      case 'delete-income':
      case 'report-income':
      case 'link-income':
      case 'unlink-income':
        return writeIncome({ command, tx, today, now })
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
        return writeCorrection({ command, tx, today, now })
      case 'save-balance':
      case 'restore-balance':
      case 'delete-balance':
        return writeCurrentBalance({ command, tx, now })
    }
  })
}
