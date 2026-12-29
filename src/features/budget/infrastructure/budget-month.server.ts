import { desc, eq, lt } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import type { BudgetMonth } from '@/features/budget/domain/budget-records'
import { budgetMonths, fixedCharges } from '@/shared/database/budget-schema.server'
import { StorageError } from '@/shared/database/storage-error'

/** @param params An active transaction, month key, and server time.
 * @returns The existing or newly initialized month.
 * @throws StorageError if no month can be read after insertion.
 */
export async function openBudgetMonth(params: { db: NodePgDatabase; month: string; now: Date }): Promise<BudgetMonth> {
  const { db, month, now } = params
  const [existing] = await db.select().from(budgetMonths).where(eq(budgetMonths.month, month))
  if (existing !== undefined) {
    return existing
  }
  const [latest] = await db.select().from(budgetMonths).where(lt(budgetMonths.month, month))
    .orderBy(desc(budgetMonths.month)).limit(1)
  const [created] = await db.insert(budgetMonths).values({
    month,
    activity: latest?.activity ?? 'bnc',
    incomeTaxIncluded: latest?.incomeTaxIncluded ?? true,
    plannedSavingsCents: latest?.plannedSavingsCents ?? 0,
    createdAt: now,
  }).onConflictDoNothing().returning()
  if (created === undefined) {
    const [winner] = await db.select().from(budgetMonths).where(eq(budgetMonths.month, month))
    if (winner === undefined) {
      throw new StorageError()
    }
    return winner
  }
  if (latest !== undefined) {
    const charges = await db.select({
      name: fixedCharges.name, amountCents: fixedCharges.amountCents, day: fixedCharges.day,
    }).from(fixedCharges).where(eq(fixedCharges.month, latest.month))
    if (charges.length > 0) {
      await db.insert(fixedCharges).values(charges.map((charge) => ({ ...charge, month })))
    }
  }
  return created
}
