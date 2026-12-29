import { z } from 'zod'
import type { BudgetMutation } from '@/features/budget/application/budget-version'
import type { BudgetCommand } from '@/features/budget/application/budget-command'
import { ACTIVITIES, CERTAINTIES, CORRECTION_TREATMENTS } from '@/features/budget/domain/budget-records'
import { ACCOUNT_KINDS } from '@/shared/domain/account-kind'
import { dateFromIso } from '@/shared/providers/real-date.provider'

const MAX_CENTS = 1_000_000_000
const MAX_NAME_LENGTH = 120
const MAX_MONTH_DAY = 31
const id = z.uuid()
const name = z.string().trim().min(1).max(MAX_NAME_LENGTH).refine((value) => !value.includes('\0'))
const cents = z.int().min(1).max(MAX_CENTS)
const savingsCents = z.int().min(0).max(MAX_CENTS)
const balanceCents = z.int().min(-MAX_CENTS).max(MAX_CENTS)
const date = z.iso.date().refine((value) => !value.startsWith('0000-'))
const month = date.refine((value) => value.endsWith('-01'))
const instant = z.union([z.date(), z.iso.datetime({ offset: true }).transform(dateFromIso)])
const settings = {
  activity: z.enum(ACTIVITIES),
  incomeTaxIncluded: z.boolean(),
  plannedSavingsCents: savingsCents,
}
const incomeShape = {
  source: name,
  amountCents: cents,
  accountKind: z.enum(ACCOUNT_KINDS),
  certainty: z.enum(CERTAINTIES),
  expectedOn: date,
  receivedOn: date.nullable(),
}
const chargeShape = {
  name,
  amountCents: cents,
  day: z.int().min(1).max(MAX_MONTH_DAY),
  paidOn: date.nullable(),
}
const savingsShape = { name, balanceCents: savingsCents }
const correctionShape = { treatment: z.enum(CORRECTION_TREATMENTS), savingsAccountId: id.nullable() }

const incomeFields = z.strictObject(incomeShape).refine(isReceivedSure)
const incomeRecord = z.strictObject({ ...incomeShape, id, transactionId: id.nullable(), createdAt: instant })
  .refine(isReceivedSure).refine((record) => record.transactionId === null || record.receivedOn !== null)
const chargeRecord = z.strictObject({ ...chargeShape, id, month, transactionId: id.nullable() })
  .refine((record) => record.transactionId === null || record.paidOn !== null)
const savingsRecord = z.strictObject({ ...savingsShape, id, balanceUpdatedOn: date, deletedAt: instant.nullable() })
const correctionFields = z.strictObject(correctionShape).refine(hasValidSavingsReference)
const correctionRecord = z.strictObject({ ...correctionShape, transactionId: id, answeredAt: instant })
  .refine(hasValidSavingsReference)
const balanceRecord = z.strictObject({ accountId: id, balanceCents, typedAt: instant, referenceSyncAt: instant })

const budgetCommand = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('save-settings'), activity: settings.activity.optional(),
    incomeTaxIncluded: settings.incomeTaxIncluded.optional(), plannedSavingsCents: settings.plannedSavingsCents.optional() })
    .refine(({ activity, incomeTaxIncluded, plannedSavingsCents }) =>
      activity !== undefined || incomeTaxIncluded !== undefined || plannedSavingsCents !== undefined),
  z.strictObject({ action: z.literal('save-income'), id: id.optional(), fields: incomeFields }),
  z.strictObject({ action: z.literal('restore-income'), record: incomeRecord }),
  z.strictObject({ action: z.literal(['delete-income', 'report-income', 'unlink-income', 'undo-report-income']), id }),
  z.strictObject({ action: z.literal('unlink-historical-income'), id, accountId: id, transactionId: id }),
  z.strictObject({ action: z.literal('link-income'), id, transactionId: id }),
  z.strictObject({ action: z.literal('save-charge'), id: id.optional(), fields: z.strictObject(chargeShape) }),
  z.strictObject({ action: z.literal('restore-charge'), record: chargeRecord }),
  z.strictObject({ action: z.literal(['delete-charge', 'unlink-charge']), id }),
  z.strictObject({ action: z.literal('link-charge'), id, transactionId: id }),
  z.strictObject({ action: z.literal('save-savings'), id: id.optional(), fields: z.strictObject(savingsShape) }),
  z.strictObject({ action: z.literal('restore-savings'), record: savingsRecord }),
  z.strictObject({ action: z.literal('delete-savings'), id }),
  z.strictObject({ action: z.literal('correct-operation'), transactionId: id, correction: correctionFields.nullable() }),
  z.strictObject({ action: z.literal('restore-correction'), record: correctionRecord }),
  z.strictObject({ action: z.literal('create-savings-answer'), transactionId: id, fields: z.strictObject(savingsShape) }),
  z.strictObject({ action: z.literal('undo-savings-answer'), transactionId: id, savingsId: id, previous: correctionRecord.nullable() }),
  z.strictObject({ action: z.literal('save-balance'), accountId: id, balanceCents, referenceSyncAt: instant }),
  z.strictObject({ action: z.literal('restore-balance'), record: balanceRecord }),
  z.strictObject({ action: z.literal('delete-balance'), accountId: id }),
]) satisfies z.ZodType<BudgetCommand>

const budgetMutation = z.strictObject({
  command: budgetCommand,
  expected: z.strictObject({ month, revision: z.int().nonnegative() }),
  creationKey: id.optional(),
}) satisfies z.ZodType<BudgetMutation>

function isReceivedSure(fields: { receivedOn: string | null; certainty: string }): boolean {
  return fields.receivedOn === null || fields.certainty === 'sure'
}

function hasValidSavingsReference(fields: { treatment: string; savingsAccountId: string | null }): boolean {
  return (fields.treatment === 'savings') === (fields.savingsAccountId !== null)
}

/** @param data Untrusted request data.
 * @returns A validated command or null for a malformed request.
 */
export function parseBudgetMutation(data: unknown): BudgetMutation | null {
  const result = budgetMutation.safeParse(data)
  return result.success ? result.data : null
}
