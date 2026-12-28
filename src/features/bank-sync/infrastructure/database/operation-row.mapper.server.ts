import type { BankOperation } from '@/features/bank-sync/domain/bank-operation'
import type { transactions } from '@/features/bank-sync/infrastructure/database/bank-sync-schema.server'

/** Converts an already-validated and masked operation to a database row.
 * @param params The operation, account, observed date and optional booked key.
 * @returns The insertable transaction row.
 */
export function toOperationRow(params: {
  operation: BankOperation
  accountId: string
  firstSeenAt: Date
  dedupKey?: string
}): typeof transactions.$inferInsert {
  return {
    ...params.operation,
    accountId: params.accountId,
    firstSeenAt: params.firstSeenAt,
    dedupKey: params.dedupKey ?? null,
  }
}
