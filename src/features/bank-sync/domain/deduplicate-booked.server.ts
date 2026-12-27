import { createHash } from 'node:crypto'
import type { BankOperation, BookedOperation } from '@/features/bank-sync/domain/bank-operation'

const HASH_ALGORITHM = 'sha256'
const SPACE_RUN = /\s+/gu

function normalizeText(text: string | null): string {
  return (text ?? '').normalize('NFKC').trim().replace(SPACE_RUN, ' ').toLowerCase()
}

/**
 * Assigns stable keys to booked operations across all pages in a fetch.
 * @param input The validated booked operations with bank text already masked.
 * @returns Booked operations and the count of extra occurrences with identical reference identities.
 */
export function deduplicateBooked(input: readonly (BankOperation & { status: 'booked' })[]) {
  const operations: BookedOperation[] = []
  const ranks = new Map<string, number>()
  let repeatedInFetch = 0

  for (const operation of input) {
    const { entryReference, effectiveDate, amountCents, currency, direction, label, counterparty } = operation
    const identity = [
      entryReference, effectiveDate.toISOString(), amountCents, currency, direction,
      normalizeText(label), normalizeText(counterparty),
    ]
    const identityDigest = createHash(HASH_ALGORITHM).update(JSON.stringify(identity)).digest('hex')
    const rank = (ranks.get(identityDigest) ?? 0) + 1
    ranks.set(identityDigest, rank)
    if (entryReference !== null && rank > 1) {
      repeatedInFetch++
    }
    const dedupKey = createHash(HASH_ALGORITHM).update(JSON.stringify([identityDigest, rank])).digest('hex')
    operations.push({ ...operation, dedupKey })
  }

  return { operations, repeatedInFetch }
}
