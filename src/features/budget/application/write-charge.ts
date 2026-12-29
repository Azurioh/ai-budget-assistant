import type { BudgetCommand, BudgetWriteOutcome } from '@/features/budget/application/budget-command'
import type { BudgetTransaction } from '@/features/budget/application/budget.repository'
import { monthOf } from '@/features/budget/domain/budget-calendar'
import { validateLink } from '@/features/budget/application/validate-link'

type ChargeCommand = Extract<BudgetCommand, { action: `${string}-charge` }>

/** @param params Validated charge action, transaction, date and current time.
 * @returns The saved and previous charge or a refusal.
 */
export async function writeCharge(params: {
  command: ChargeCommand
  tx: BudgetTransaction
  today: string
  now: Date
}): Promise<BudgetWriteOutcome> {
  const { command, tx, today, now } = params
  const id = command.action === 'restore-charge' ? command.record.id : command.id
  const previous = id === undefined ? null : await tx.findCharge(id)
  const month = monthOf(today)
  if (previous !== null && previous.month !== month) {
    return { ok: false, code: 'INVALID_INPUT' }
  }
  if (command.action === 'restore-charge') {
    const { record } = command
    if (record.month !== month) {
      return { ok: false, code: 'INVALID_INPUT' }
    }
    if (record.transactionId !== null) {
      const link = await validateLink({
        tx, transactionId: record.transactionId, target: { kind: 'charge', id: record.id },
        accountKind: null, today, checkWindow: previous?.transactionId !== record.transactionId,
      })
      if (!link.ok) {
        return link
      }
      if (record.amountCents !== link.operation.amountCents || record.paidOn !== link.operation.effectiveOn) {
        return { ok: false, code: 'LINK_LOCKED' }
      }
    }
    await tx.openMonth({ month, now })
    return { ok: true, previous, record: await tx.saveCharge(record) }
  }
  if (command.action === 'save-charge') {
    if (id !== undefined && previous === null) {
      return { ok: false, code: 'RECORD_NOT_FOUND' }
    }
    const { fields } = command
    if (previous?.transactionId != null && (previous.amountCents !== fields.amountCents || previous.paidOn !== fields.paidOn)) {
      return { ok: false, code: 'LINK_LOCKED' }
    }
    await tx.openMonth({ month, now })
    const record = await tx.saveCharge({ ...fields, id, month, transactionId: previous?.transactionId ?? null })
    return { ok: true, previous, record }
  }
  if (previous === null) {
    return { ok: false, code: 'RECORD_NOT_FOUND' }
  }
  switch (command.action) {
    case 'delete-charge':
      await tx.deleteCharge(previous.id)
      return { ok: true, previous, record: null }
    case 'unlink-charge': {
      const record = await tx.saveCharge({ ...previous, transactionId: null })
      return { ok: true, previous, record }
    }
    case 'link-charge': {
      if (previous.transactionId !== null) {
        return { ok: false, code: 'LINK_LOCKED' }
      }
      const link = await validateLink({
        tx, transactionId: command.transactionId, target: { kind: 'charge', id: previous.id },
        accountKind: null, today, checkWindow: true,
      })
      if (!link.ok) {
        return link
      }
      const record = await tx.saveCharge({
        ...previous, amountCents: link.operation.amountCents, paidOn: link.operation.effectiveOn, transactionId: link.operation.id,
      })
      return { ok: true, previous, record }
    }
  }
}
