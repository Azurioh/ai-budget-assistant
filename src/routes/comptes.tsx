import { useCallback } from 'react'
import { euros } from '@/features/budget/presentation/budget-display'
import { BudgetReadNotice } from '@/features/budget/presentation/budget-notices'
import { useBudgetRead, readBudgetSnapshot } from '@/features/budget/presentation/use-budget-read'
import { HistoricalIncomeLinks } from '@/features/budget/presentation/historical-income-links'
import { useParisDayRefresh } from '@/features/budget/presentation/use-paris-day-refresh'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { z } from 'zod'
import { BankDashboardPage } from '@/features/bank-sync/presentation/bank-dashboard-page'
import { useBankDashboard } from '@/features/bank-sync/presentation/use-bank-dashboard'
import { getBankDashboard } from '@/features/bank-sync/presentation/server/bank-sync.functions'
import { AccountDialog } from '@/features/budget/presentation/account-dialog'
import { AccountFeedback } from '@/features/budget/presentation/account-feedback'
import { AccountClassifyCard, operationUndoId } from '@/features/budget/presentation/account-classify-card'
import { AccountOperations } from '@/features/budget/presentation/account-operations'
import { SavingsAccounts } from '@/features/budget/presentation/account-sections'
import { BalanceAction, CurrentAccountBalanceCard } from '@/features/budget/presentation/current-account-balance-card'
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
    const [result, budget] = await Promise.all([
      getBankDashboard({ data: deps }).catch(() => ({ ok: false, code: 'BANK_DATA_UNAVAILABLE' } as const)),
      readBudgetSnapshot(),
    ])
    return { bank: { query: deps, result }, budget }
  },
  component: Comptes,
})

function Comptes() {
  const router = useRouter()
  const loaded = Route.useLoaderData()
  const { snapshot: budget, unavailable } = useBudgetRead(loaded.budget)
  const { snapshot: lastBank } = useBudgetRead(loaded.bank.result.ok ? loaded.bank : null)
  const dashboard = lastBank?.result.ok ? lastBank.result.dashboard : null
  const query = Route.useSearch()
  const navigate = Route.useNavigate()
  const refresh = useCallback(() => router.invalidate({ filter: ({ routeId }) => routeId === Route.id, sync: true }), [router])
  const bank = useBankDashboard({ result: loaded.bank.result, refresh })
  const readNotice = budget && unavailable ? <BudgetReadNotice refresh={refresh} /> : null
  const historyAvailable = lastBank?.query.account === query.account && lastBank?.query.page === query.page

  useParisDayRefresh({ nextDay: budget?.nextDay, refresh })
  const model = useAccountActions({
    budget, refresh, unavailable,
    write: saveBudget, readBalance, sync: bank.sync,
  })
  const undoId = operationUndoId(model.notice?.undo)
  const undoInCard = undoId !== null && budget?.operations.some(({ id }) => id === undoId)
  const feedbackNotice = undoInCard && model.notice ? { ...model.notice, undo: null } : model.notice
  const accounts = new Map(budget?.currentAccounts.map((account) => [account.id, account]))

  const firstWithoutBalance = dashboard?.accounts.find(({ id }) => {
    const account = accounts.get(id)
    return account !== undefined && account.saved === null
  })
  const primaryAccount = firstWithoutBalance && accounts.get(firstWithoutBalance.id)
  const typed = [...accounts.values()].flatMap(({ saved }) => saved ? [saved.balanceCents] : [])
  const total = typed.length > 0 ? euros(typed.reduce((sum, cents) => sum + cents, 0)) : undefined
  const totalNote = typed.length === 0
    ? 'Saisis tes soldes pour voir le total de tes comptes courants.'
    : typed.length < accounts.size
      ? `Soldes saisis pour ${typed.length} compte${typed.length === 1 ? '' : 's'} sur ${accounts.size}.`
      : 'Total des soldes saisis.'

  return (
    <BankDashboardPage
      {...bank}
      dashboard={dashboard}
      amount={total}
      amountNote={budget ? totalNote : undefined}
      bankReadFailed={!loaded.bank.result.ok}
      historyAvailable={historyAvailable}
      query={query}
      writesDisabled={unavailable || !loaded.bank.result.ok}
      authorizationNotice={query.typeConserve === 1 ? 'Le type du compte a été conservé. Pour le changer, délie d’abord les revenus liés à ce compte.' : undefined}
      setQuery={(search) => { void navigate({ search, resetScroll: false }) }}
      primaryBalance={primaryAccount && <BalanceAction account={primaryAccount} model={model} primary bankBusy={bank.action !== null} />}
      balance={(id) => {
        const account = accounts.get(id)
        return account && <CurrentAccountBalanceCard account={account} model={model} bankBusy={bank.action !== null} />
      }}
      historicalLinks={(accountId) => budget && <HistoricalIncomeLinks accountId={accountId} budget={budget} model={model} />}
      classify={budget && <AccountClassifyCard key={budget.settings.month} budget={budget} model={model} />}
      savings={budget && <SavingsAccounts budget={budget} model={model} />}
      monthlyOperations={budget
        ? <AccountOperations key={budget.settings.month} budget={budget} model={model} />
        : <div><p role="alert">Impossible d’afficher les soldes et les opérations du mois.</p>
          <button type="button" className="budget-action" onClick={() => { void refresh() }}>Réessayer</button></div>}
      feedback={<>
        {!model.editing && readNotice}
        <AccountFeedback {...model} notice={dashboard ? feedbackNotice : model.notice} />
        {budget && model.editing && <AccountDialog target={model.editing} budget={budget} model={model} readNotice={readNotice} />}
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
