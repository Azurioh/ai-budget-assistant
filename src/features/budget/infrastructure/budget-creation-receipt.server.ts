import { createHash } from 'node:crypto'
import type { CreationReceipt } from '@/features/budget/application/budget-version'
import type { budgetRevisions } from '@/shared/database/budget-schema.server'
import { StorageError } from '@/shared/database/storage-error'
import { dateFromIso } from '@/shared/providers/real-date.provider'

type StoredCreation = NonNullable<typeof budgetRevisions.$inferSelect['creation']>

/** @param content Canonical request content.
 * @returns A digest for replay comparison without storing the request. */
export function creationContentDigest(content: string): string {
  return createHash('sha256').update(content).digest('hex')
}

/** @param receipt Original result of a successful creation.
 * @returns JSON-safe data for exact replay. */
export function storeCreation(receipt: CreationReceipt): StoredCreation {
  const { record, contributionDeltaCents, previousCorrection } = receipt.outcome
  if (record === null) {
    throw new StorageError()
  }
  let created: StoredCreation['record']
  if ('source' in record) {
    created = { ...record, createdAt: record.createdAt.toISOString() }
  } else if ('day' in record) {
    created = record
  } else if ('balanceUpdatedOn' in record && record.deletedAt === null) {
    created = { ...record, deletedAt: null }
  } else {
    throw new StorageError()
  }
  return {
    month: receipt.version.month, contentDigest: creationContentDigest(receipt.content), record: created,
    ...(contributionDeltaCents === undefined ? {} : { contributionDeltaCents }),
    ...(previousCorrection === undefined ? {} : {
      previousCorrection: previousCorrection === null ? null : {
        ...previousCorrection, answeredAt: previousCorrection.answeredAt.toISOString(),
      },
    }),
  }
}

/** @param stored Persisted creation data.
 * @returns The original successful outcome with dates restored. */
export function loadCreation(stored: StoredCreation): CreationReceipt['outcome'] {
  const { record, contributionDeltaCents, previousCorrection } = stored
  return {
    ok: true, previous: null, record: 'source' in record ? { ...record, createdAt: dateFromIso(record.createdAt) } : record,
    ...(contributionDeltaCents === undefined ? {} : { contributionDeltaCents }),
    ...(previousCorrection === undefined ? {} : {
      previousCorrection: previousCorrection === null ? null : {
        ...previousCorrection, answeredAt: dateFromIso(previousCorrection.answeredAt),
      },
    }),
  }
}
