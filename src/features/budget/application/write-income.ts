import type { BudgetCommand, BudgetWriteResult } from '@/features/budget/application/budget-command'
import type { BudgetTransaction } from '@/features/budget/application/budget.repository'
import { monthOf, shiftDay } from '@/features/budget/domain/budget-calendar'
import { calculateContributions } from '@/features/budget/domain/contributions'
import type { BudgetMonth, Income } from '@/features/budget/domain/budget-records'
import { validateLink } from '@/features/budget/application/validate-link'

type IncomeCommand = Extract<BudgetCommand, { action: `${string}-income` }>

/** @param params Validated income action, transaction, date and current time.
 * @returns The saved and previous income or a refusal.
 */
export async function writeIncome(params: {
  command: IncomeCommand
  tx: BudgetTransaction
  today: string
  now: Date
}): Promise<BudgetWriteResult> {
  const { command, tx, today, now } = params
  const id = command.action === 'restore-income' ? command.record.id : command.id
  const previous = id === undefined ? null : await tx.findIncome(id)
  if (command.action === 'restore-income') {
    return restoreIncome({ record: command.record, previous, tx, today })
  }
  if (command.action === 'save-income') {
    if (id !== undefined && previous === null) {
      return { ok: false, code: 'RECORD_NOT_FOUND' }
    }
    const { fields } = command
    if (previous?.transactionId != null && (previous.amountCents !== fields.amountCents
      || previous.accountKind !== fields.accountKind || previous.receivedOn !== fields.receivedOn)) {
      return { ok: false, code: 'LINK_LOCKED' }
    }
    return saveWithContributionDelta({ tx, today, now, previous, fields: {
      ...fields, id, transactionId: previous?.transactionId ?? null, createdAt: previous?.createdAt ?? now,
    } })
  }
  if (previous === null) {
    return { ok: false, code: 'RECORD_NOT_FOUND' }
  }
  switch (command.action) {
    case 'delete-income':
      await tx.deleteIncome(previous.id)
      return { ok: true, previous, record: null }
    case 'report-income': {
      const currentMonth = monthOf(today)
      const previousMonth = monthOf(shiftDay({ date: currentMonth, days: -1 }))
      if (previous.receivedOn !== null || monthOf(previous.expectedOn) !== previousMonth) {
        return { ok: false, code: 'INVALID_INPUT' }
      }
      const record = await tx.saveIncome({ ...previous, expectedOn: today })
      return { ok: true, previous, record }
    }
    case 'unlink-income': {
      const record = await tx.saveIncome({ ...previous, transactionId: null })
      return { ok: true, previous, record }
    }
    case 'link-income': {
      if (previous.transactionId !== null) {
        return { ok: false, code: 'LINK_LOCKED' }
      }
      const link = await validateLink({
        tx, transactionId: command.transactionId, target: { kind: 'income', id: previous.id },
        accountKind: previous.accountKind, today, checkWindow: true,
      })
      if (!link.ok) {
        return link
      }
      return saveWithContributionDelta({ tx, today, now, previous, fields: {
        ...previous, amountCents: link.operation.amountCents, receivedOn: link.operation.effectiveOn,
        transactionId: link.operation.id, certainty: 'sure',
      } })
    }
  }
}

async function restoreIncome(params: {
  record: Income
  previous: Income | null
  tx: BudgetTransaction
  today: string
}): Promise<BudgetWriteResult> {
  const { record, previous, tx, today } = params
  if (record.transactionId !== null) {
    const link = await validateLink({
      tx, transactionId: record.transactionId, target: { kind: 'income', id: record.id },
      accountKind: record.accountKind, today, checkWindow: previous?.transactionId !== record.transactionId,
    })
    if (!link.ok) {
      return link
    }
    if (record.amountCents !== link.operation.amountCents || record.receivedOn !== link.operation.effectiveOn) {
      return { ok: false, code: 'LINK_LOCKED' }
    }
  }
  return { ok: true, previous, record: await tx.saveIncome(record) }
}

async function saveWithContributionDelta(params: {
  tx: BudgetTransaction
  today: string
  now: Date
  previous: Income | null
  fields: Omit<Income, 'id'> & { id?: string }
}): Promise<BudgetWriteResult> {
  const { tx, today, now, previous, fields } = params
  const month = monthOf(today)
  const settings = await tx.openMonth({ month, now })
  const incomes = await tx.readIncomes(month)
  const record = await tx.saveIncome(fields)
  const contributionDeltaCents = deducted({ settings, incomes: [
    ...incomes.filter((income) => income.id !== record.id),
    ...[record].filter((income) => monthOf(income.expectedOn) === month),
  ] }) - deducted({ settings, incomes })
  return { ok: true, previous, record, contributionDeltaCents }
}

function deducted(params: { settings: BudgetMonth; incomes: readonly Income[] }): number {
  return calculateContributions(params).deductedCents
}
