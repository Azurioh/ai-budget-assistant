import { createFileRoute, useRouter } from '@tanstack/react-router'
import { BudgetUnavailable } from '@/features/budget/presentation/budget-notices'
import { BudgetScreen } from '@/features/budget/presentation/budget-screen'
import { getBudgetMonth } from '@/features/budget/presentation/server/budget.functions'

/** Loads the owner's current-month income and eligible previous-month income. */
export const Route = createFileRoute('/revenus')({
  loader: () => getBudgetMonth(),
  component: Revenus,
})

function Revenus() {
  const result = Route.useLoaderData()
  const router = useRouter()
  if (!result.ok) {
    return <BudgetUnavailable />
  }
  return <BudgetScreen page="income" budget={result.budget} refresh={() => router.invalidate({ sync: true })} />
}
