import { and, eq, gte, isNotNull, lt, or } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import type { BudgetRepository, BudgetTransaction } from '@/features/budget/application/budget.repository'
import { monthOf, nextMonth, shiftDay } from '@/features/budget/domain/budget-calendar'
import { openBudgetMonth } from '@/features/budget/infrastructure/budget-month.server'
import { readBudgetOperations } from '@/features/budget/infrastructure/budget-operations.server'
import { DrizzleBudgetTransaction } from '@/features/budget/infrastructure/drizzle-budget-transaction.server'
import { accounts } from '@/shared/database/bank-sync-schema.server'
import { LOCK_BUDGET, readBudgetRevision } from '@/shared/database/budget-revision.server'
import { accountBalances, budgetMonths, fixedCharges, incomes, operationCorrections, savingsAccounts } from '@/shared/database/budget-schema.server'
import { databaseOperation } from '@/shared/database/database-operation.server'
import { StorageError } from '@/shared/database/storage-error'

/** PostgreSQL budget adapter for atomic month initialization and validated writes. */
export class DrizzleBudgetRepository implements BudgetRepository {
  /** @param db PostgreSQL database handle. */
  constructor(private readonly db: NodePgDatabase) {}

  /** @inheritdoc */
  readMonth(params: Parameters<BudgetRepository['readMonth']>[0]) {
    return databaseOperation(async () => {
      await this.db.transaction(async (tx) => {
        await tx.execute(LOCK_BUDGET)
        await openBudgetMonth({ db: tx, ...params })
      })
      return this.db.transaction(async (tx) => {
        const { month } = params
        const [settings] = await tx.select().from(budgetMonths).where(eq(budgetMonths.month, month))
        if (settings === undefined) {
          throw new StorageError()
        }
        const prior = monthOf(shiftDay({ date: month, days: -1 }))
        const chargeRows = await tx.select().from(fixedCharges).where(eq(fixedCharges.month, month)).orderBy(fixedCharges.day, fixedCharges.id)
        const incomeRows = await tx.select().from(incomes)
          .where(or(
            and(gte(incomes.expectedOn, prior), lt(incomes.expectedOn, nextMonth(month))),
            and(lt(incomes.expectedOn, prior), isNotNull(incomes.transactionId)),
          ))
          .orderBy(incomes.expectedOn, incomes.id)
        const currentAccounts = await tx.select({ id: accounts.id, kind: accounts.kind, lastBookedSyncAt: accounts.lastBookedSyncAt })
          .from(accounts).orderBy(accounts.kind, accounts.id)
        const savings = await tx.select().from(savingsAccounts).orderBy(savingsAccounts.name, savingsAccounts.id)
        const corrections = await tx.select().from(operationCorrections)
        const balances = await tx.select().from(accountBalances)
        const operations = await readBudgetOperations(tx)
        const { revision } = await readBudgetRevision(tx)
        return {
          settings, revision, incomes: incomeRows, charges: chargeRows, savings, operations, corrections, accounts: currentAccounts, balances,
        }
      }, { isolationLevel: 'repeatable read', accessMode: 'read only' })
    })
  }

  /** @inheritdoc */
  write<T>(operation: (tx: BudgetTransaction) => Promise<T>): Promise<T> {
    return databaseOperation(() => this.db.transaction(async (tx) => {
      // Links span two tables. Serialize validation and writes for the single owner's budget.
      await tx.execute(LOCK_BUDGET)
      return operation(new DrizzleBudgetTransaction(tx))
    }))
  }
}
