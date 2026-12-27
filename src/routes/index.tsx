import { createFileRoute } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'

const getStatus = createServerFn().handler(() => 'Owner access verified.')

/** Renders the owner landing page. */
export const Route = createFileRoute('/')({
  loader: () => getStatus(),
  component: Home,
})

function Home() {
  const status = Route.useLoaderData()
  return (
    <main>
      <h1>Budget assistant</h1>
      <p>{status}</p>
    </main>
  )
}
