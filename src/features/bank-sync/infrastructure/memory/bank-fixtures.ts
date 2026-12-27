import type { BankAccountAccess, BankSession } from '@/features/bank-sync/application/ports/bank-client'
import type { BankOperation, BankOperationBatch, BookedOperation } from '@/features/bank-sync/domain/bank-operation'

/** An example timestamp independent of the current time. */
export const SYNC_DATE = new Date('2026-03-15T12:00:00Z')
/** A fictional bank account and consent. */
export const FICTIONAL_ACCOUNT: BankAccountAccess = {
  uid: 'e1111111-1111-4111-8111-111111111111',
  identificationHash: 'fictional-fingerprint',
  kind: null,
  ibanLast4: '1234',
  currency: 'EUR',
  product: 'Fictional current account',
  cashAccountType: 'CACC',
}
/** An example session containing one linked account. */
export const FICTIONAL_SESSION: BankSession = {
  sessionId: 'fictional-session',
  validUntil: new Date('2026-08-15T12:00:00Z'),
  accounts: [FICTIONAL_ACCOUNT],
}
/** An example booked debit. */
export const BOOKED_OPERATION: BookedOperation = {
  source: 'bank', status: 'booked', amountCents: 935, currency: 'EUR', direction: 'debit',
  effectiveDate: new Date('2026-03-10T00:00:00Z'), bookingDate: null, transactionDate: null, valueDate: null,
  label: 'Fictional purchase', counterparty: null, bankCode: null, entryReference: null, dedupKey: 'fictional-key',
}
/** The same example debit in pending state before it is booked. */
export const PENDING_OPERATION: BankOperation = {
  source: 'bank', status: 'pending', amountCents: BOOKED_OPERATION.amountCents,
  currency: BOOKED_OPERATION.currency, direction: BOOKED_OPERATION.direction, effectiveDate: BOOKED_OPERATION.effectiveDate,
  bookingDate: null, transactionDate: null, valueDate: null, label: BOOKED_OPERATION.label,
  counterparty: null, bankCode: null, entryReference: null,
}

/** Builds normalized history for a fictional fetch.
 * @param operations The booked and pending operations.
 * @returns A complete batch with matching counts.
 */
export function makeBankBatch(operations: { booked: readonly BookedOperation[]; pending: readonly BankOperation[] }): BankOperationBatch {
  return {
    ...operations, pages: 1, received: operations.booked.length + operations.pending.length, repeatedInFetch: 0,
    ignoredByStatus: { SCHD: 0, CNCL: 0, RJCT: 0, OTHR: 0 }, unreadable: 0,
  }
}
