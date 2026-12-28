import { createServerFn } from '@tanstack/react-start'
import { getCookie, setCookie } from '@tanstack/react-start/server'

const COOKIE = 'budget-theme'
const COOKIE_MAX_AGE = 31_536_000

/** The two Vert appearance options. */
export type Theme = 'light' | 'dark'

/** @returns The validated theme to render on the server. */
export const getTheme = createServerFn({ method: 'GET' })
  .handler((): Theme => getCookie(COOKIE) === 'dark' ? 'dark' : 'light')

/** Persists a validated theme for this device. */
export const saveTheme = createServerFn({ method: 'POST' })
  .validator((data: unknown) => data)
  .handler(({ data }) => {
    if (data !== 'light' && data !== 'dark') {
      return false
    }
    setCookie(COOKIE, data, { path: '/', httpOnly: true, sameSite: 'lax', maxAge: COOKIE_MAX_AGE })
    return true
  })
