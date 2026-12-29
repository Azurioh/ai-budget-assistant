import { and, eq, gte, lt } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import type { BudgetTransaction } from '@/features/budget/application/budget.repository'
import { nextMonth } from '@/features/budget/domain/budget-calendar'
import { creationContentDigest, loadCreation, storeCreation } from '@/features/budget/infrastructure/budget-creation-receipt.server'
import { openBudgetMonth } from '@/features/budget/infrastructure/budget-month.server'
import { findBudgetOperation } from '@/features/budget/infrastructure/budget-operations.server'
import { accounts, syncRuns } from '@/shared/database/bank-sync-schema.server'
import { readBudgetRevision } from '@/shared/database/budget-revision.server'
import { accountBalances, budgetMonths, budgetRevisions, fixedCharges, incomes, operationCorrections, savingsAccounts } from '@/shared/database/budget-schema.server'
import { StorageError } from '@/shared/database/storage-error'

/** Storage scoped to an existing write transaction. */
export class DrizzleBudgetTransaction implements BudgetTransaction {
  /** @param db Active transaction handle. */
  constructor(private readonly db: NodePgDatabase) {}

  /** @inheritdoc */
  readRevision() {
    return readBudgetRevision(this.db)
  }

  /** @inheritdoc */
  async findCreation({ key, content }: Parameters<BudgetTransaction['findCreation']>[0]) {
    const [row] = await this.db.select({ revision: budgetRevisions.revision, creation: budgetRevisions.creation })
      .from(budgetRevisions).where(eq(budgetRevisions.creationKey, key))
    if (row?.creation == null) {
      return null
    }
    if (row.creation.contentDigest !== creationContentDigest(content)) {
      return 'conflict' as const
    }
    return { outcome: loadCreation(row.creation), version: { month: row.creation.month, revision: row.revision } }
  }

  /** @inheritdoc */
  async appendRevision({ revision, carry, correctionUndo, creation }: Parameters<BudgetTransaction['appendRevision']>[0]) {
    if (revision > 1) {
      await this.db.update(budgetRevisions).set({ correctionUndo: null }).where(eq(budgetRevisions.revision, revision - 1))
    }
    await this.db.insert(budgetRevisions).values({
      revision, carry, correctionUndo, creationKey: creation?.key, creation: creation && storeCreation(creation),
    })
  }

  /** @inheritdoc */
  openMonth(params: Parameters<BudgetTransaction['openMonth']>[0]) {
    return openBudgetMonth({ db: this.db, ...params })
  }

  /** @inheritdoc */
  async saveMonth(record: Parameters<BudgetTransaction['saveMonth']>[0]) {
    await this.db.update(budgetMonths).set(record).where(eq(budgetMonths.month, record.month))
  }

  /** @inheritdoc */
  readIncomes(month: string) {
    return this.db.select().from(incomes)
      .where(and(gte(incomes.expectedOn, month), lt(incomes.expectedOn, nextMonth(month))))
  }

  /** @inheritdoc */
  async findIncome(id: string) {
    const [row] = await this.db.select().from(incomes).where(eq(incomes.id, id))
    return row ?? null
  }

  /** @inheritdoc */
  async saveIncome(record: Parameters<BudgetTransaction['saveIncome']>[0]) {
    const [row] = await this.db.insert(incomes).values(record).onConflictDoUpdate({ target: incomes.id, set: record }).returning()
    return requireSaved(row)
  }

  /** @inheritdoc */
  async deleteIncome(id: string) {
    await this.db.delete(incomes).where(eq(incomes.id, id))
  }

  /** @inheritdoc */
  async findCharge(id: string) {
    const [row] = await this.db.select().from(fixedCharges).where(eq(fixedCharges.id, id))
    return row ?? null
  }

  /** @inheritdoc */
  async saveCharge(record: Parameters<BudgetTransaction['saveCharge']>[0]) {
    const [row] = await this.db.insert(fixedCharges).values(record)
      .onConflictDoUpdate({ target: fixedCharges.id, set: record }).returning()
    return requireSaved(row)
  }

  /** @inheritdoc */
  async deleteCharge(id: string) {
    await this.db.delete(fixedCharges).where(eq(fixedCharges.id, id))
  }

  /** @inheritdoc */
  async findSavings(id: string) {
    const [row] = await this.db.select().from(savingsAccounts).where(eq(savingsAccounts.id, id))
    return row ?? null
  }

  /** @inheritdoc */
  async saveSavings(record: Parameters<BudgetTransaction['saveSavings']>[0]) {
    const [row] = await this.db.insert(savingsAccounts).values(record)
      .onConflictDoUpdate({ target: savingsAccounts.id, set: record }).returning()
    return requireSaved(row)
  }

  /** @inheritdoc */
  findOperation(query: Parameters<BudgetTransaction['findOperation']>[0]) {
    return findBudgetOperation({ db: this.db, query })
  }

  /** @inheritdoc */
  async findCorrection(id: string) {
    const [row] = await this.db.select().from(operationCorrections).where(eq(operationCorrections.transactionId, id))
    return row ?? null
  }

  /** @inheritdoc */
  async saveCorrection(record: Parameters<BudgetTransaction['saveCorrection']>[0]) {
    await this.db.insert(operationCorrections).values(record)
      .onConflictDoUpdate({ target: operationCorrections.transactionId, set: record })
  }

  /** @inheritdoc */
  async deleteCorrection(id: string) {
    await this.db.delete(operationCorrections).where(eq(operationCorrections.transactionId, id))
  }

  /** @inheritdoc */
  async findCurrentAccount(id: string) {
    const [row] = await this.db.select({ id: accounts.id, kind: accounts.kind, lastBookedSyncAt: accounts.lastBookedSyncAt })
      .from(accounts).where(eq(accounts.id, id)).for('update')
    return row ?? null
  }

  /** @inheritdoc */
  async hasSuccessfulSync(params: Parameters<BudgetTransaction['hasSuccessfulSync']>[0]) {
    const [row] = await this.db.select({ id: syncRuns.id }).from(syncRuns)
      .where(and(eq(syncRuns.accountId, params.accountId), eq(syncRuns.status, 'succeeded'),
        eq(syncRuns.finishedAt, params.finishedAt))).limit(1)
    return row !== undefined
  }

  /** @inheritdoc */
  async findBalance(id: string) {
    const [row] = await this.db.select().from(accountBalances).where(eq(accountBalances.accountId, id))
    return row ?? null
  }

  /** @inheritdoc */
  async saveBalance(record: Parameters<BudgetTransaction['saveBalance']>[0]) {
    await this.db.insert(accountBalances).values(record)
      .onConflictDoUpdate({ target: accountBalances.accountId, set: record })
  }

  /** @inheritdoc */
  async deleteBalance(accountId: string) {
    await this.db.delete(accountBalances).where(eq(accountBalances.accountId, accountId))
  }
}

function requireSaved<T>(row: T | undefined): T {
  if (row === undefined) {
    throw new StorageError()
  }
  return row
}
