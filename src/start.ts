import { createCsrfMiddleware, createMiddleware, createStart } from '@tanstack/react-start'
import { forbiddenResponse, isOwner } from '@/shared/access/owner-access.server'
import { getRuntimeConfig } from '@/shared/config/runtime-config.server'

const ownerMiddleware = createMiddleware().server(({ request, next }) => {
  const { OWNER_TAILSCALE_LOGIN: ownerLogin } = getRuntimeConfig()
  if (!isOwner({ headers: request.headers, ownerLogin })) {
    return forbiddenResponse()
  }
  return next()
})

const csrfMiddleware = createCsrfMiddleware({
  filter: ({ handlerType }) => handlerType === 'serverFn',
})

/** Configures the global middleware for pages, server routes and server functions. */
export const startInstance = createStart(() => ({
  requestMiddleware: [ownerMiddleware, csrfMiddleware],
}))
