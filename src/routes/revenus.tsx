import { useBudgetRead, readBudgetSnapshot } from '@/features/budget/presentation/use-budget-read'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { BudgetUnavailable } from '@/features/budget/presentation/budget-notices'
import { BudgetScreen } from '@/features/budget/presentation/budget-screen'

/** Loads the owner's current-month income and eligible previous-month income. */
export const Route = createFileRoute('/revenus')({
  loader: () => readBudgetSnapshot(),
  component: Revenus,
})

function Revenus() {
  const { snapshot: budget, unavailable } = useBudgetRead(Route.useLoaderData())
  const router = useRouter()
  const refresh = () => router.invalidate({ filter: ({ routeId }) => routeId === Route.id, sync: true })
  if (!budget) {
    return <BudgetUnavailable refresh={refresh} />
  }
  return <BudgetScreen page="income" budget={budget} unavailable={unavailable} refresh={refresh} />
}
