import { createFileRoute, useRouter } from '@tanstack/react-router'
import { BudgetUnavailable } from '@/features/budget/presentation/budget-notices'
import { ChargesPage } from '@/features/budget/presentation/charges-page'
import { getBudgetMonth } from '@/features/budget/presentation/server/budget.functions'

/** Loads current charges, contribution settings and planned savings. */
export const Route = createFileRoute('/charges')({
  loader: () => getBudgetMonth(),
  component: Charges,
})

function Charges() {
  const result = Route.useLoaderData()
  const router = useRouter()
  if (!result.ok) {
    return <BudgetUnavailable />
  }
  return <ChargesPage key={result.budget.settings.month} budget={result.budget} refresh={() => router.invalidate({ sync: true })} />
}
