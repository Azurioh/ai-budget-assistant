import { createHash } from 'node:crypto'
import type { BankOperation, BookedOperation } from '@/features/bank-sync/domain/bank-operation'

const HASH_ALGORITHM = 'sha256'
const SPACE_RUN = /\s+/gu

/**
 * Assigns stable keys to booked operations across all pages in a fetch.
 * @param input The validated booked operations with bank text already masked.
 * @returns Unique booked operations and the count of repeated references with identical key fields.
 */
export function deduplicateBooked(input: readonly (BankOperation & { status: 'booked' })[]) {
  const operations: BookedOperation[] = []
  const seenReferences = new Set<string>()
  const ranks = new Map<string, number>()
  let repeatedInFetch = 0

  for (const operation of input) {
    const { entryReference, effectiveDate, amountCents, currency, direction, label } = operation
    const identity = [effectiveDate.toISOString(), amountCents, currency, direction]
    const hash = createHash(HASH_ALGORITHM)
    let dedupKey: string

    if (entryReference !== null) {
      dedupKey = hash.update(JSON.stringify(['reference', entryReference, ...identity])).digest('hex')
      if (seenReferences.has(dedupKey)) {
        repeatedInFetch++
        continue
      }
      seenReferences.add(dedupKey)
    } else {
      const normalizedLabel = (label ?? '').normalize('NFKC').trim().replace(SPACE_RUN, ' ').toLowerCase()
      const base = hash.update(JSON.stringify(['ranked', ...identity, normalizedLabel])).digest('hex')
      const rank = (ranks.get(base) ?? 0) + 1
      ranks.set(base, rank)
      dedupKey = `${base}:${rank}`
    }

    operations.push({ ...operation, dedupKey })
  }

  return { operations, repeatedInFetch }
}
