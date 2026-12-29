import type { BudgetRepository } from '@/features/budget/application/budget.repository'
import { monthOf, shiftDay } from '@/features/budget/domain/budget-calendar'
import { calculateBudget } from '@/features/budget/domain/calculate-budget'
import { calculateCurrentAccountBalance } from '@/features/budget/domain/current-account-balance'
import { suggestLinks } from '@/features/budget/domain/link-suggestions'
import { transferQuestions } from '@/features/budget/domain/transfer-questions'
import { isMonthlyOperation, treatOperations } from '@/features/budget/domain/treat-operations'
import type { DateProvider } from '@/shared/providers/date.provider'
import { nextParisDay, parisDate } from '@/shared/providers/paris-date'

const MANUAL_LINK_LOOKBACK = 10
const BALANCE_SYNC_FRESH_MS = 15 * 60 * 1_000

/** @param params Budget repository and server clock.
 * @returns The current Paris month, including calculated totals and actionable records.
 */
export async function readBudget(params: { repository: BudgetRepository; clock: DateProvider }) {
  const now = params.clock.now()
  const today = parisDate(now)
  const month = monthOf(today)
  const previousMonth = monthOf(shiftDay({ date: month, days: -1 }))
  const snapshot = await params.repository.readMonth({ month, now })
  const { settings, incomes, charges, operations, corrections, accounts, balances } = snapshot
  const savings = snapshot.savings.filter((account) => account.deletedAt === null)
  const treated = treatOperations({ operations, corrections, savings })
  const monthlyOperations = treated.filter((operation) => isMonthlyOperation({ operation, month, today }))
  const currentIncomes = incomes.filter((income) => monthOf(income.expectedOn) === month)
  const previousUnreceived = incomes.filter((income) => monthOf(income.expectedOn) === previousMonth && income.receivedOn === null)
  const earliest = shiftDay({ date: month, days: -MANUAL_LINK_LOOKBACK })
  const linkable = treated.filter((operation) => operation.status === 'booked' && operation.currency === 'EUR'
    && operation.treatment !== 'linked' && operation.treatment !== 'contribution-payment'
    && operation.effectiveOn >= earliest && operation.effectiveOn <= today)
  const links = suggestLinks({ incomes: currentIncomes, charges, operations: linkable })
  const questions = transferQuestions({ monthlyOperations, history: treated, suggestions: links, savings })
  const operationAccounts = new Map(operations.map(({ id, accountId }) => [id, accountId]))
  const historicalLinks = incomes.flatMap(({ id, source, expectedOn, receivedOn, amountCents, transactionId }) => {
    const accountId = transactionId && operationAccounts.get(transactionId)
    return accountId && transactionId && expectedOn < month
      ? [{ id, source, expectedOn, receivedOn, amountCents, accountId, transactionId }]
      : []
  })
  const currentAccounts = accounts.map((account) => {
    const saved = balances.find((balance) => balance.accountId === account.id) ?? null
    const balance = saved === null ? null : calculateCurrentAccountBalance({
      typedCents: saved.balanceCents,
      typedOn: parisDate(saved.typedAt),
      referenceSyncAt: saved.referenceSyncAt,
      operations: operations.filter((operation) => operation.accountId === account.id),
    })
    return {
      ...account,
      saved,
      balance,
      needsBalanceSync: account.lastBookedSyncAt === null || +now - +account.lastBookedSyncAt >= BALANCE_SYNC_FRESH_MS,
    }
  })
  return {
    today, nextDay: nextParisDay(now), version: { month, revision: snapshot.revision }, settings, incomes: currentIncomes, previousUnreceived, charges, savings, operations: monthlyOperations,
    linkable, links, questions, currentAccounts, historicalLinks,
    questionCount: questions.length,
    calculation: calculateBudget({ today, settings, incomes: currentIncomes, charges, operations: monthlyOperations }),
  }
}
