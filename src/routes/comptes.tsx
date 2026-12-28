import { createFileRoute, useRouter } from '@tanstack/react-router'
import { z } from 'zod'
import { BankDashboardPage } from '@/features/bank-sync/presentation/bank-dashboard-page'
import { useBankDashboard } from '@/features/bank-sync/presentation/use-bank-dashboard'
import { getBankDashboard } from '@/features/bank-sync/presentation/server/bank-sync.functions'

const dashboardSearch = z.object({
  account: z.uuid().optional().catch(undefined),
  page: z.int().positive().catch(1),
})

/** Loads the protected dashboard and keeps the selected account and page in the URL. */
export const Route = createFileRoute('/comptes')({
  validateSearch: dashboardSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => getBankDashboard({ data: deps }),
  component: Comptes,
})

function Comptes() {
  const router = useRouter()
  const result = Route.useLoaderData()
  const query = Route.useSearch()
  const navigate = Route.useNavigate()
  const model = useBankDashboard({ result, refresh: router.invalidate })
  return (
    <BankDashboardPage
      {...model}
      query={query}
      setQuery={(search) => { void navigate({ search, resetScroll: false }) }}
    />
  )
}
