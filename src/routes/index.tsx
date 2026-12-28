import { createFileRoute, redirect, useRouter } from '@tanstack/react-router'
import { BudgetUnavailable } from '@/features/budget/presentation/budget-notices'
import { BudgetScreen } from '@/features/budget/presentation/budget-screen'
import { getBudgetMonth } from '@/features/budget/presentation/server/budget.functions'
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
  loader: async () => {
    const [result, view] = await Promise.all([getBudgetMonth(), getMonthView()])
    return { result, view }
  },
  component: Month,
})

function Month() {
  const { result, view } = Route.useLoaderData()
  const router = useRouter()
  if (!result.ok) {
    return <BudgetUnavailable />
  }
  return <BudgetScreen page="month" budget={result.budget} initialView={view} refresh={() => router.invalidate({ sync: true })} />
}
