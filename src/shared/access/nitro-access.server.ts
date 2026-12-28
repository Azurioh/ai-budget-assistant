import { definePlugin } from 'nitro'
import { getRuntimeConfig } from '@/shared/config/runtime-config.server'
import { logEvent } from '@/shared/logging/logger.server'
import { forbiddenResponse, isOwner } from '@/shared/access/owner-access.server'

const DOCUMENT_POLICY = "frame-ancestors 'none'; img-src 'self' data: blob:"
const HTML_MEDIA_TYPE = 'text/html'

/** Enforces owner access at the HTTP boundary, including Nitro static assets. */
export default definePlugin((app) => {
  const { OWNER_TAILSCALE_LOGIN: ownerLogin } = getRuntimeConfig()
  const fetch = app.fetch

  app.fetch = async (request) => {
    if (!isOwner({ headers: request.headers, ownerLogin })) {
      return forbiddenResponse()
    }

    try {
      const response = await fetch(request)
      const headers = new Headers(response.headers)
      headers.set('Referrer-Policy', 'no-referrer')
      headers.set('Cache-Control', 'no-store')
      if (headers.get('Content-Type')?.startsWith(HTML_MEDIA_TYPE)) {
        headers.append('Content-Security-Policy', DOCUMENT_POLICY)
      }
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      })
    } catch {
      logEvent({ event: 'request_failed', httpStatus: 500, errorCode: 'UNEXPECTED' })
      return new Response('Internal Server Error', {
        status: 500,
        headers: { 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store' },
      })
    }
  }
})
