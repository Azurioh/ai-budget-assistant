import type { CorrectionUndo, CreationReceipt, IncomeCarry } from '@/features/budget/application/budget-version'
import type {
  AccountBalance, BudgetMonth, BudgetOperation, CurrentAccount, FixedCharge, Income, OperationCorrection, SavingsAccount,
} from '@/features/budget/domain/budget-records'

/** Rows used to display the active month. */
export interface BudgetSnapshot {
  revision: number
  settings: BudgetMonth
  incomes: Income[]
  charges: FixedCharge[]
  savings: SavingsAccount[]
  operations: BudgetOperation[]
  corrections: OperationCorrection[]
  accounts: CurrentAccount[]
  balances: AccountBalance[]
}

/** Storage operations sharing one transaction for validation and mutation. */
export interface BudgetTransaction {
  readRevision(): Promise<{ revision: number; carry: IncomeCarry | null; correctionUndo: CorrectionUndo | null }>
  findCreation(params: { key: string; content: string }): Promise<Omit<CreationReceipt, 'key' | 'content'> | 'conflict' | null>
  appendRevision(params: { revision: number; carry?: IncomeCarry; correctionUndo?: CorrectionUndo; creation?: CreationReceipt }): Promise<void>
  openMonth(params: { month: string; now: Date }): Promise<BudgetMonth>
  saveMonth(record: BudgetMonth): Promise<void>
  readIncomes(month: string): Promise<Income[]>
  findIncome(id: string): Promise<Income | null>
  saveIncome(record: Omit<Income, 'id'> & { id?: string }): Promise<Income>
  deleteIncome(id: string): Promise<void>
  findCharge(id: string): Promise<FixedCharge | null>
  saveCharge(record: Omit<FixedCharge, 'id'> & { id?: string }): Promise<FixedCharge>
  deleteCharge(id: string): Promise<void>
  findSavings(id: string): Promise<SavingsAccount | null>
  saveSavings(record: Omit<SavingsAccount, 'id'> & { id?: string }): Promise<SavingsAccount>
  findOperation(params: { id: string; ignoreLinkFor: { kind: 'income' | 'charge'; id: string } | null }): Promise<BudgetOperation | null>
  findCorrection(id: string): Promise<OperationCorrection | null>
  saveCorrection(record: OperationCorrection): Promise<void>
  deleteCorrection(id: string): Promise<void>
  findCurrentAccount(id: string): Promise<CurrentAccount | null>
  hasSuccessfulSync(params: { accountId: string; finishedAt: Date }): Promise<boolean>
  findBalance(id: string): Promise<AccountBalance | null>
  saveBalance(record: AccountBalance): Promise<void>
  deleteBalance(id: string): Promise<void>
}

/** Budget persistence port. */
export interface BudgetRepository {
  readMonth(params: { month: string; now: Date }): Promise<BudgetSnapshot>
  write<T>(operation: (tx: BudgetTransaction) => Promise<T>): Promise<T>
}
