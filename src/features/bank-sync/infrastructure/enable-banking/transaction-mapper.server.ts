import { z } from 'zod'
import type { BankOperation, IgnoredBankStatus } from '@/features/bank-sync/domain/bank-operation'
import { prepareBookedOperation, type PreparedBookedOperation } from '@/features/bank-sync/domain/deduplicate-booked.server'
import { maskOperationText } from '@/features/bank-sync/domain/mask-ibans'
import { parseAmountCents } from '@/features/bank-sync/domain/parse-amount-cents'
import { dateFromIso } from '@/shared/providers/real-date.provider'

const statusSchema = z.object({
  status: z.enum(['BOOK', 'PDNG', 'HOLD', 'SCHD', 'CNCL', 'RJCT', 'OTHR']),
})
const textSchema = z.string().refine((value) => !value.includes('\0'))
const nameSchema = z.object({ name: textSchema.nullish() }).nullish()
// ISO permits year zero; PostgreSQL dates do not.
const dateSchema = z.iso.date().refine((value) => !value.startsWith('0000-')).nullish()
const operationSchema = z.object({
  transaction_amount: z.object({ amount: z.string(), currency: z.string().regex(/^[A-Z]{3}$/) }),
  credit_debit_indicator: z.enum(['CRDT', 'DBIT']),
  booking_date: dateSchema,
  transaction_date: dateSchema,
  value_date: dateSchema,
  remittance_information: z.array(textSchema).nullish(),
  note: textSchema.nullish(),
  debtor: nameSchema,
  creditor: nameSchema,
  bank_transaction_code: z.object({ code: textSchema.nullish() }).nullish(),
  entry_reference: textSchema.nullish(),
})

type MappingResult =
  | { kind: 'booked'; booked: PreparedBookedOperation }
  | { kind: 'pending'; operation: BankOperation & { status: 'pending' } }
  | { kind: 'ignored'; status: IgnoredBankStatus }
  | { kind: 'unreadable' }

function nonBlankText(value: string | null | undefined): string | null {
  return value == null || value.trim() === '' ? null : value
}

function parseDate(value: string | null | undefined): Date | null {
  return value == null ? null : dateFromIso(value)
}

/**
 * Validates one unknown Enable Banking operation and masks all retained bank text.
 * @param value One entry from a validated transactions page.
 * @returns A normalized operation or a countable rejection.
 */
export function mapTransaction(value: unknown): MappingResult {
  const statusResult = statusSchema.safeParse(value)
  if (!statusResult.success) {
    return { kind: 'unreadable' }
  }

  const { status } = statusResult.data
  if (status === 'SCHD' || status === 'CNCL' || status === 'RJCT' || status === 'OTHR') {
    return { kind: 'ignored', status }
  }

  const result = operationSchema.safeParse(value)
  if (!result.success) {
    return { kind: 'unreadable' }
  }

  const transaction = result.data
  const amountCents = parseAmountCents(transaction.transaction_amount.amount)
  const bookingDate = parseDate(transaction.booking_date)
  const transactionDate = parseDate(transaction.transaction_date)
  const valueDate = parseDate(transaction.value_date)
  const effectiveDate = bookingDate ?? transactionDate ?? valueDate
  if (amountCents === null || effectiveDate === null) {
    return { kind: 'unreadable' }
  }

  const credit = transaction.credit_debit_indicator === 'CRDT'
  const operation = {
    source: 'bank',
    amountCents,
    currency: transaction.transaction_amount.currency,
    direction: credit ? 'credit' : 'debit',
    bookingDate,
    transactionDate,
    valueDate,
    effectiveDate,
    label: nonBlankText(transaction.remittance_information?.join(' ')) ?? nonBlankText(transaction.note),
    counterparty: nonBlankText(credit ? transaction.debtor?.name : transaction.creditor?.name),
    bankCode: nonBlankText(transaction.bank_transaction_code?.code),
    entryReference: nonBlankText(transaction.entry_reference),
  } satisfies Omit<BankOperation, 'status'>

  if (status === 'BOOK') {
    return { kind: 'booked', booked: prepareBookedOperation(operation) }
  }
  return { kind: 'pending', operation: { ...maskOperationText(operation), status: 'pending' } }
}
