import { useBudgetRead, readBudgetSnapshot } from '@/features/budget/presentation/use-budget-read'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { BudgetUnavailable } from '@/features/budget/presentation/budget-notices'
import { ChargesPage } from '@/features/budget/presentation/charges-page'

/** Loads current charges, contribution settings and planned savings. */
export const Route = createFileRoute('/charges')({
  loader: () => readBudgetSnapshot(),
  component: Charges,
})

function Charges() {
  const { snapshot: budget, unavailable } = useBudgetRead(Route.useLoaderData())
  const router = useRouter()
  if (!budget) {
    return <BudgetUnavailable />
  }
  return <ChargesPage budget={budget} unavailable={unavailable} refresh={() => router.invalidate({ sync: true })} />
}
