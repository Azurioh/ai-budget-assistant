import { createRouter } from '@tanstack/react-router'
import { routeTree } from '@/routeTree.gen'

/**
 * Creates the application router for a request or client session.
 * @returns The configured router.
 */
export function getRouter() {
  return createRouter({ routeTree })
}
