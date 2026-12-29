import { and, eq, ne } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { transactions } from '@/shared/database/bank-sync-schema.server'
import { incomes } from '@/shared/database/budget-schema.server'
import type { AccountKind } from '@/shared/domain/account-kind'

/** @param params The transaction holding the account lock and the proposed kind.
 * @returns Whether at least one linked income has a conflicting kind.
 */
export async function hasConflictingIncomeLink(params: { db: NodePgDatabase; accountId: string; kind: AccountKind }) {
  const { db, accountId, kind } = params
  const [income] = await db.select({ id: incomes.id }).from(incomes)
    .innerJoin(transactions, eq(transactions.id, incomes.transactionId))
    .where(and(eq(transactions.accountId, accountId), ne(incomes.accountKind, kind))).limit(1)
  return income !== undefined
}
