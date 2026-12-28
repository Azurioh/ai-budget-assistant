import { desc, sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { budgetRevisions } from '@/shared/database/budget-schema.server'

/** One lock covers budget validation, writes, and bank-data deletion. */
export const LOCK_BUDGET = sql`select pg_advisory_xact_lock(621617, 1)`

/** @param db Transaction whose snapshot defines the revision.
 * @returns Latest revision and, if applicable, the carry it can reverse.
 */
export async function readBudgetRevision(db: NodePgDatabase) {
  const [last] = await db.select({ revision: budgetRevisions.revision, carry: budgetRevisions.carry, correctionUndo: budgetRevisions.correctionUndo })
    .from(budgetRevisions).orderBy(desc(budgetRevisions.revision)).limit(1)
  return last ?? { revision: 0, carry: null, correctionUndo: null }
}
