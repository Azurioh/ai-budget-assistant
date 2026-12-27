import { z } from 'zod'
import type { BankOperation, IgnoredBankStatus } from '@/features/bank-sync/domain/bank-operation'
import { maskIbans } from '@/features/bank-sync/domain/mask-ibans'
import { parseAmountCents } from '@/features/bank-sync/domain/parse-amount-cents'
import { dateFromIso } from '@/shared/providers/real-date.provider'

const statusSchema = z.object({
  status: z.enum(['BOOK', 'PDNG', 'HOLD', 'SCHD', 'CNCL', 'RJCT', 'OTHR']),
})
const nameSchema = z.object({ name: z.string().nullish() }).nullish()
const dateSchema = z.iso.date().nullish()
const operationSchema = z.object({
  transaction_amount: z.object({ amount: z.string(), currency: z.string().regex(/^[A-Z]{3}$/) }),
  credit_debit_indicator: z.enum(['CRDT', 'DBIT']),
  booking_date: dateSchema,
  transaction_date: dateSchema,
  value_date: dateSchema,
  remittance_information: z.array(z.string()).nullish(),
  note: z.string().nullish(),
  debtor: nameSchema,
  creditor: nameSchema,
  bank_transaction_code: z.object({ code: z.string().nullish() }).nullish(),
  entry_reference: z.string().nullish(),
})

type MappingResult =
  | { kind: 'booked'; operation: BankOperation & { status: 'booked' } }
  | { kind: 'pending'; operation: BankOperation & { status: 'pending' } }
  | { kind: 'ignored'; status: IgnoredBankStatus }
  | { kind: 'unreadable' }

function maskText(value: string | null | undefined): string | null {
  return value == null || value.trim() === '' ? null : maskIbans(value)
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
    label: maskText(transaction.remittance_information?.join(' ')) ?? maskText(transaction.note),
    counterparty: maskText(credit ? transaction.debtor?.name : transaction.creditor?.name),
    bankCode: maskText(transaction.bank_transaction_code?.code),
    entryReference: maskText(transaction.entry_reference),
  } satisfies Omit<BankOperation, 'status'>

  if (status === 'BOOK') {
    return { kind: 'booked', operation: { ...operation, status: 'booked' } }
  }
  return { kind: 'pending', operation: { ...operation, status: 'pending' } }
}
