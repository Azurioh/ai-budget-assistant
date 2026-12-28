import type { BudgetRepository, BudgetSnapshot, BudgetTransaction } from '@/features/budget/application/budget.repository'
import type { CorrectionUndo, CreationReceipt, IncomeCarry } from '@/features/budget/application/budget-version'
import type { BudgetMonth } from '@/features/budget/domain/budget-records'

type Run = { accountId: string; finishedAt: Date; successful: boolean }
type State = Omit<BudgetSnapshot, 'settings'> & { months: BudgetMonth[]; runs: Run[]; carry: IncomeCarry | null; correctionUndo: CorrectionUndo | null; creations: CreationReceipt[] }

/** Transactional in-memory budget repository for server tests. */
export class InMemoryBudgetRepository implements BudgetRepository {
  private state: State
  private nextId = 0
  private queue = Promise.resolve()

  /** @param seed The fixtures known before a command runs. */
  constructor(seed: Partial<State> = {}) {
    this.state = structuredClone({
      months: [], incomes: [], charges: [], savings: [], operations: [], corrections: [], accounts: [], balances: [], runs: [], carry: null, correctionUndo: null, creations: [], revision: 0,
      ...seed,
    })
  }

  /** @inheritdoc */
  async readMonth(params: Parameters<BudgetRepository['readMonth']>[0]): Promise<BudgetSnapshot> {
    return this.run(async (state) => {
      const settings = await transaction({ state, generateId: this.generateId.bind(this) }).openMonth(params)
      const { accounts, balances, charges, corrections, incomes, operations, savings, revision } = state
      return { settings, accounts, balances, charges: charges.filter((charge) => charge.month === params.month), corrections, incomes, operations, savings, revision }
    })
  }

  /** @inheritdoc */
  write<T>(operation: (tx: BudgetTransaction) => Promise<T>): Promise<T> {
    return this.run((state) => operation(transaction({ state, generateId: this.generateId.bind(this) })))
  }

  private run<T>(operation: (state: State) => Promise<T>): Promise<T> {
    const pending = this.queue.then(async () => {
      const state = structuredClone(this.state)
      const result = await operation(state)
      this.state = state
      return structuredClone(result)
    })
    this.queue = pending.then(() => undefined, () => undefined)
    return pending
  }

  private generateId(): string {
    this.nextId++
    return `00000000-0000-4000-8000-${String(this.nextId).padStart(12, '0')}`
  }
}

function transaction(params: { state: State; generateId: () => string }): BudgetTransaction {
  const { state, generateId } = params
  return {
    readRevision: async () => ({ revision: state.revision, carry: state.carry, correctionUndo: state.correctionUndo }),
    findCreation: async ({ key, content }) => {
      const receipt = state.creations.find((candidate) => candidate.key === key)
      if (receipt === undefined) {
        return null
      }
      return receipt.content === content ? receipt : 'conflict'
    },
    appendRevision: async ({ revision, carry, correctionUndo, creation }) => {
      state.revision = revision
      state.carry = carry ?? null
      state.correctionUndo = correctionUndo ?? null
      if (creation !== undefined) {
        state.creations.push(creation)
      }
    },
    openMonth: async ({ month, now }) => {
      const current = state.months.find((row) => row.month === month)
      if (current !== undefined) {
        return current
      }
      const latest = state.months.filter((row) => row.month < month).toSorted((a, b) => b.month.localeCompare(a.month))[0]
      const settings: BudgetMonth = {
        activity: latest?.activity ?? 'bnc', incomeTaxIncluded: latest?.incomeTaxIncluded ?? true,
        plannedSavingsCents: latest?.plannedSavingsCents ?? 0, month, createdAt: now,
      }
      state.months.push(settings)
      state.charges.push(...state.charges.filter((row) => row.month === latest?.month)
        .map((row) => ({ ...row, month, id: generateId(), paidOn: null, transactionId: null })))
      return settings
    },
    saveMonth: async (record) => { state.months = [...state.months.filter((row) => row.month !== record.month), record] },
    readIncomes: async (month) => state.incomes.filter((row) => row.expectedOn.startsWith(month.slice(0, 7))),
    findIncome: async (id) => state.incomes.find((row) => row.id === id) ?? null,
    saveIncome: async (record) => {
      const saved = { ...record, id: record.id ?? generateId() }
      state.incomes = saveRow({ rows: state.incomes, saved })
      return saved
    },
    deleteIncome: async (id) => { state.incomes = state.incomes.filter((row) => row.id !== id) },
    findCharge: async (id) => state.charges.find((row) => row.id === id) ?? null,
    saveCharge: async (record) => {
      const saved = { ...record, id: record.id ?? generateId() }
      state.charges = saveRow({ rows: state.charges, saved })
      return saved
    },
    deleteCharge: async (id) => { state.charges = state.charges.filter((row) => row.id !== id) },
    findSavings: async (id) => state.savings.find((row) => row.id === id) ?? null,
    saveSavings: async (record) => {
      const saved = { ...record, id: record.id ?? generateId() }
      state.savings = saveRow({ rows: state.savings, saved })
      return saved
    },
    findOperation: async ({ id, ignoreLinkFor }) => {
      const row = state.operations.find((candidate) => candidate.id === id)
      if (row === undefined) {
        return null
      }
      const incomeLink = state.incomes.some((income) => income.transactionId === id
        && (ignoreLinkFor?.kind !== 'income' || income.id !== ignoreLinkFor.id))
      const chargeLink = state.charges.some((charge) => charge.transactionId === id
        && (ignoreLinkFor?.kind !== 'charge' || charge.id !== ignoreLinkFor.id))
      return { ...row, linked: row.linked || incomeLink || chargeLink }
    },
    findCorrection: async (id) => state.corrections.find((row) => row.transactionId === id) ?? null,
    saveCorrection: async (record) => {
      state.corrections = [...state.corrections.filter((row) => row.transactionId !== record.transactionId), record]
    },
    deleteCorrection: async (id) => { state.corrections = state.corrections.filter((row) => row.transactionId !== id) },
    findCurrentAccount: async (id) => state.accounts.find((row) => row.id === id) ?? null,
    hasSuccessfulSync: async ({ accountId, finishedAt }) => state.runs.some((run) =>
      run.accountId === accountId && run.successful && +run.finishedAt === +finishedAt),
    findBalance: async (id) => state.balances.find((row) => row.accountId === id) ?? null,
    saveBalance: async (record) => { state.balances = [...state.balances.filter((row) => row.accountId !== record.accountId), record] },
    deleteBalance: async (id) => { state.balances = state.balances.filter((row) => row.accountId !== id) },
  }
}

function saveRow<T extends { id: string }>(params: { rows: T[]; saved: T }): T[] {
  return [...params.rows.filter((row) => row.id !== params.saved.id), params.saved]
}
