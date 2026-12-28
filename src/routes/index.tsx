import { useBudgetRead, readBudgetSnapshot } from '@/features/budget/presentation/use-budget-read'
import { createFileRoute, redirect, useRouter } from '@tanstack/react-router'
import { BudgetUnavailable } from '@/features/budget/presentation/budget-notices'
import { BudgetScreen } from '@/features/budget/presentation/budget-screen'
import { getMonthView } from '@/features/budget/presentation/server/month-view.functions'

const LEGACY_ACCOUNT_SEARCH_PARAMS = ['account', 'page']

/** Loads the owner's current month and the validated view preference. */
export const Route = createFileRoute('/')({
  beforeLoad: ({ location }) => {
    const search = new URLSearchParams(location.searchStr)
    if (LEGACY_ACCOUNT_SEARCH_PARAMS.some((param) => search.has(param))) {
      throw redirect({ href: `/comptes${location.searchStr}` })
    }
  },
  loader: loadMonth,
  component: Month,
})

function Month() {
  const { snapshot, unavailable } = useBudgetRead<NonNullable<Awaited<ReturnType<typeof loadMonth>>>>(Route.useLoaderData())
  const router = useRouter()
  const refresh = () => router.invalidate({ filter: ({ routeId }) => routeId === Route.id, sync: true })
  if (!snapshot) {
    return <BudgetUnavailable refresh={refresh} />
  }
  return <BudgetScreen page="month" budget={snapshot.budget} initialView={snapshot.view} unavailable={unavailable} refresh={refresh} />
}

async function loadMonth() {
  const [budget, view] = await Promise.all([readBudgetSnapshot(), getMonthView().catch(() => 'releve' as const)])
  return budget ? { budget, view } : null
}
