import { createHash } from 'node:crypto'
import type { BankOperation, BookedOperation } from '@/features/bank-sync/domain/bank-operation'
import { maskOperationText } from '@/features/bank-sync/domain/mask-ibans'

const HASH_ALGORITHM = 'sha256'
const SPACE_RUN = /\s+/gu

function normalizeText(text: string | null): string {
  return (text ?? '').normalize('NFKC').trim().replace(SPACE_RUN, ' ').toLowerCase()
}

/** A booked operation with masked display text and its pre-mask identity digest. */
export interface PreparedBookedOperation {
  operation: BankOperation & { status: 'booked' }
  identityDigest: string
}

/**
 * Hashes the normalized original identity and returns only the digest and masked operation.
 * @param operation The validated operation, with original text still in memory.
 * @returns The masked operation and the digest used to assign its rank.
 */
export function prepareBookedOperation(operation: Omit<BankOperation, 'status'>): PreparedBookedOperation {
  const { entryReference, effectiveDate, amountCents, currency, direction, label, counterparty } = operation
  const identity = [
    normalizeText(entryReference), effectiveDate.toISOString(), amountCents, currency, direction,
    normalizeText(label), normalizeText(counterparty),
  ]
  const identityDigest = createHash(HASH_ALGORITHM).update(JSON.stringify(identity)).digest('hex')
  return { operation: { ...maskOperationText(operation), status: 'booked' }, identityDigest }
}

/**
 * Assigns stable keys to booked operations across all pages in a fetch.
 * @param input The validated booked operations with bank text already masked.
 * @returns Booked operations and the count of extra occurrences with identical reference identities.
 */
export function deduplicateBooked(input: readonly PreparedBookedOperation[]) {
  const operations: BookedOperation[] = []
  const ranks = new Map<string, number>()
  let repeatedInFetch = 0

  for (const { operation, identityDigest } of input) {
    const rank = (ranks.get(identityDigest) ?? 0) + 1
    ranks.set(identityDigest, rank)
    if (operation.entryReference !== null && rank > 1) {
      repeatedInFetch++
    }
    const dedupKey = createHash(HASH_ALGORITHM).update(JSON.stringify([identityDigest, rank])).digest('hex')
    operations.push({ ...operation, dedupKey })
  }

  return { operations, repeatedInFetch }
}
