import { isNotNull, sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { accounts, authAttempts, connections, syncRuns, transactions } from '@/shared/database/bank-sync-schema.server'
import { LOCK_BUDGET, readBudgetRevision } from '@/shared/database/budget-revision.server'
import { accountBalances, budgetRevisions, operationCorrections } from '@/shared/database/budget-schema.server'
import { databaseOperation } from '@/shared/database/database-operation.server'

/** @param db PostgreSQL database handle.
 * @returns Whether deletion and subsequent compaction both finished.
 * @throws StorageError if the deletion transaction fails.
 */
export async function deleteBankData(db: NodePgDatabase): Promise<'wiped' | 'vacuum-failed'> {
  await databaseOperation(() => db.transaction(async (tx) => {
    await tx.execute(LOCK_BUDGET)
    const { revision } = await readBudgetRevision(tx)
    await tx.insert(budgetRevisions).values({ revision: revision + 1 })
    await tx.update(budgetRevisions).set({ creation: null, creationKey: null })
      .where(sql`${budgetRevisions.creation} ? 'previousCorrection'`)
    await tx.update(budgetRevisions).set({ correctionUndo: null }).where(isNotNull(budgetRevisions.correctionUndo))
    await tx.delete(operationCorrections)
    await tx.delete(accountBalances)
    await tx.delete(transactions)
    await tx.delete(syncRuns)
    await tx.delete(accounts)
    await tx.delete(connections)
    await tx.delete(authAttempts)
  }))

  try {
    await db.execute(sql`VACUUM FULL ${budgetRevisions}, ${operationCorrections}, ${accountBalances}, ${transactions}, ${syncRuns},
      ${accounts}, ${connections}, ${authAttempts}`)
    return 'wiped'
  } catch {
    return 'vacuum-failed'
  }
}
