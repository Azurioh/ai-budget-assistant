import { and, desc, eq, ne, sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import type { BudgetTransaction } from '@/features/budget/application/budget.repository'
import type { BudgetOperation } from '@/features/budget/domain/budget-records'
import { accounts, transactions } from '@/shared/database/bank-sync-schema.server'
import { fixedCharges, incomes } from '@/shared/database/budget-schema.server'

const projection = {
  id: transactions.id,
  accountId: transactions.accountId,
  accountKind: accounts.kind,
  status: transactions.status,
  amountCents: transactions.amountCents,
  currency: transactions.currency,
  direction: transactions.direction,
  effectiveDate: transactions.effectiveDate,
  label: transactions.label,
  firstSeenAt: transactions.firstSeenAt,
}

/** @param db Transaction used to read bank operations across month boundaries.
 * @returns Budget operations with cross-month link state.
 */
export async function readBudgetOperations(db: NodePgDatabase): Promise<BudgetOperation[]> {
  const rows = await db.select({
    ...projection,
    linked: sql<boolean>`(${incomes.id} is not null or ${fixedCharges.id} is not null)`,
  }).from(transactions).innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .leftJoin(incomes, eq(incomes.transactionId, transactions.id))
    .leftJoin(fixedCharges, eq(fixedCharges.transactionId, transactions.id))
    .orderBy(desc(transactions.effectiveDate), transactions.id)
  return rows.map(({ effectiveDate, ...row }) => ({ ...row, effectiveOn: effectiveDate.toISOString().slice(0, 10) }))
}

/** @param params The write transaction and operation lookup.
 * @returns The locked operation and whether a different record links to it.
 */
export async function findBudgetOperation(params: {
  db: NodePgDatabase
  query: Parameters<BudgetTransaction['findOperation']>[0]
}): Promise<BudgetOperation | null> {
  const { db, query: { id, ignoreLinkFor } } = params
  // Sync writes acquire the account lock before locking operations.
  const [account] = await db.select({ id: accounts.id }).from(accounts)
    .innerJoin(transactions, eq(transactions.accountId, accounts.id))
    .where(eq(transactions.id, id)).for('update', { of: accounts })
  if (!account) {
    return null
  }
  const [row] = await db.select(projection).from(transactions)
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .where(eq(transactions.id, id)).for('update', { of: transactions })
  if (row === undefined) {
    return null
  }
  const [income] = await db.select({ id: incomes.id }).from(incomes).where(and(eq(incomes.transactionId, id),
    ignoreLinkFor?.kind === 'income' ? ne(incomes.id, ignoreLinkFor.id) : undefined))
  const [charge] = await db.select({ id: fixedCharges.id }).from(fixedCharges).where(and(eq(fixedCharges.transactionId, id),
    ignoreLinkFor?.kind === 'charge' ? ne(fixedCharges.id, ignoreLinkFor.id) : undefined))
  const { effectiveDate, ...operation } = row
  return { ...operation, effectiveOn: effectiveDate.toISOString().slice(0, 10), linked: income !== undefined || charge !== undefined }
}
