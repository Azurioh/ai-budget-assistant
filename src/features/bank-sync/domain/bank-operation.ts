/** A validated, masked operation from a bank feed. */
export interface BankOperation {
  readonly source: 'bank'
  readonly status: 'booked' | 'pending'
  readonly amountCents: number
  readonly currency: string
  readonly direction: 'credit' | 'debit'
  readonly bookingDate: Date | null
  readonly transactionDate: Date | null
  readonly valueDate: Date | null
  readonly effectiveDate: Date
  readonly label: string | null
  readonly counterparty: string | null
  readonly bankCode: string | null
  readonly entryReference: string | null
}

/** A booked operation with a persistent identity within its account. */
export type BookedOperation = BankOperation & { readonly status: 'booked'; readonly dedupKey: string }

/** Statuses that the sync counts without storing. */
export type IgnoredBankStatus = 'SCHD' | 'CNCL' | 'RJCT' | 'OTHR'

/** The normalized result of reading a complete account window. */
export interface BankOperationBatch {
  readonly booked: readonly BookedOperation[]
  readonly pending: readonly BankOperation[]
  readonly pages: number
  readonly received: number
  readonly repeatedInFetch: number
  readonly ignoredByStatus: Readonly<Record<IgnoredBankStatus, number>>
  readonly unreadable: number
}
