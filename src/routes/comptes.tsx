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
})

/** Loads budget and bank display data, keeping the history filter and page in the URL. */
export const Route = createFileRoute('/comptes')({
  validateSearch: dashboardSearch,
  loaderDeps: ({ search }) => search,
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

  async function syncBalance(accountId: string) {
    if (!await bank.sync(accountId)) {
      return null
    }
    const updated = await getBudgetMonth()
    return updated.ok ? updated.budget.currentAccounts.find(({ id }) => id === accountId)?.lastBookedSyncAt ?? null : null
  }

  const model = useAccountActions({ refresh: () => router.invalidate({ sync: true }), write: saveBudget, sync: syncBalance })
  const accounts = new Map(budget?.currentAccounts.map((account) => [account.id, account]))

  return (
    <BankDashboardPage
      {...bank}
      query={query}
      setQuery={(search) => { void navigate({ search, resetScroll: false }) }}
      balance={(id) => {
        const account = accounts.get(id)
        return account && <CurrentAccountBalanceCard account={account} model={model} bankBusy={bank.action !== null} />
      }}
      savings={budget && <SavingsAccounts budget={budget} model={model} />}
      monthlyOperations={budget
        ? <MonthlyAccountOperations budget={budget} model={model} />
        : <p role="alert">Impossible d’afficher les soldes et les opérations du mois. Recharge la page pour réessayer.</p>}
      feedback={<>
        <AccountFeedback {...model} />
        {budget && model.editing && <AccountDialog target={model.editing} budget={budget} model={model} />}
      </>}
    />
  )
}
