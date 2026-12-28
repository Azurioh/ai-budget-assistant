import { HistoricalIncomeLinks } from '@/features/budget/presentation/historical-income-links'
import { useParisDayRefresh } from '@/features/budget/presentation/use-paris-day-refresh'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { z } from 'zod'
import { BankDashboardPage } from '@/features/bank-sync/presentation/bank-dashboard-page'
import { useBankDashboard } from '@/features/bank-sync/presentation/use-bank-dashboard'
import { getBankDashboard } from '@/features/bank-sync/presentation/server/bank-sync.functions'
import { AccountDialog } from '@/features/budget/presentation/account-dialog'
import { AccountFeedback } from '@/features/budget/presentation/account-feedback'
import { MonthlyAccountOperations, SavingsAccounts } from '@/features/budget/presentation/account-sections'
import { CurrentAccountBalanceCard } from '@/features/budget/presentation/current-account-balance-card'
import { getBudgetMonth, saveBudget } from '@/features/budget/presentation/server/budget.functions'
import { useAccountActions } from '@/features/budget/presentation/use-account-actions'

const dashboardSearch = z.object({
  account: z.uuid().optional().catch(undefined),
  page: z.int().positive().catch(1),
  typeConserve: z.literal(1).optional().catch(undefined),
})

/** Loads budget and bank display data, keeping the history filter and page in the URL. */
export const Route = createFileRoute('/comptes')({
  validateSearch: dashboardSearch,
  loaderDeps: ({ search: { account, page } }) => ({ account, page }),
  loader: async ({ deps }) => {
    const [result, budgetResult] = await Promise.all([getBankDashboard({ data: deps }), getBudgetMonth()])
    return { result, budgetResult }
  },
  component: Comptes,
})

function Comptes() {
  const router = useRouter()
  const { result, budgetResult } = Route.useLoaderData()
  const query = Route.useSearch()
  const navigate = Route.useNavigate()
  const bank = useBankDashboard({ result, refresh: router.invalidate })
  const budget = budgetResult.ok ? budgetResult.budget : null

  useParisDayRefresh({ nextDay: budget?.nextDay, refresh: () => router.invalidate({ sync: true }) })
  const model = useAccountActions({
    budget, refresh: () => router.invalidate({ sync: true }),
    write: saveBudget, readBalance, sync: bank.sync,
  })
  const accounts = new Map(budget?.currentAccounts.map((account) => [account.id, account]))

  return (
    <BankDashboardPage
      {...bank}
      query={query}
      authorizationNotice={query.typeConserve === 1 ? 'Le type du compte a été conservé. Pour le changer, délie d’abord les revenus liés à ce compte.' : undefined}
      setQuery={(search) => { void navigate({ search, resetScroll: false }) }}
      balance={(id) => {
        const account = accounts.get(id)
        return account && <CurrentAccountBalanceCard account={account} model={model} bankBusy={bank.action !== null} />
      }}
      historicalLinks={(accountId) => budget && <HistoricalIncomeLinks accountId={accountId} budget={budget} model={model} />}
      savings={budget && <SavingsAccounts budget={budget} model={model} />}
      monthlyOperations={budget
        ? <MonthlyAccountOperations budget={budget} model={model} />
        : <div><p role="alert">Impossible d’afficher les soldes et les opérations du mois.</p>
          <button type="button" className="budget-action" onClick={() => { void router.invalidate() }}>Réessayer</button></div>}
      feedback={<>
        <AccountFeedback {...model} />
        {budget && model.editing && <AccountDialog target={model.editing} budget={budget} model={model} />}
      </>}
    />
  )
}

async function readBalance(accountId: string) {
  const updated = await getBudgetMonth()
  if (!updated.ok) {
    return null
  }
  const account = updated.budget.currentAccounts.find(({ id }) => id === accountId)
  return account ? { ...account, version: updated.budget.version } : null
}
