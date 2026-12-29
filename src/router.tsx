import { createRouter, useRouter } from '@tanstack/react-router'
import { routeTree } from '@/routeTree.gen'

/**
 * Creates the application router for a request or client session.
 * @returns The configured router.
 */
export function getRouter() {
  return createRouter({ routeTree, defaultPendingComponent: Loading, defaultErrorComponent: RouteError })
}

function Loading() {
  return <main className="budget-page"><p role="status">Chargement…</p></main>
}

function RouteError() {
  const router = useRouter()
  return <main className="budget-page">
    <h1>Page indisponible</h1>
    <p role="alert">Impossible d’afficher cette page pour le moment.</p>
    <button className="budget-action" type="button" onClick={() => { void router.invalidate() }}>Réessayer</button>
  </main>
}
