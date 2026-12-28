const LOGIN_HEADER = 'Tailscale-User-Login'

/**
 * Checks the identity that Tailscale Serve supplied.
 * @param params Request headers and the validated owner login.
 * @returns Whether the header matches the owner, ignoring case.
 */
export function isOwner(params: { headers: Headers; ownerLogin: string }) {
  const login = params.headers.get(LOGIN_HEADER)
  return login !== null && login !== '' && login.toLowerCase() === params.ownerLogin.toLowerCase()
}

/**
 * Creates the fixed refusal response.
 * @returns A plain-text 403 response with no application content.
 */
export function forbiddenResponse() {
  return new Response('Forbidden', {
    status: 403,
    headers: {
      'Cache-Control': 'no-store',
      'Content-Type': 'text/plain; charset=utf-8',
      'Referrer-Policy': 'no-referrer',
    },
  })
}
