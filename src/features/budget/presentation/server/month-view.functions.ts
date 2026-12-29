import { createServerFn } from '@tanstack/react-start'
import { getCookie, setCookie } from '@tanstack/react-start/server'

const COOKIE = 'budget-view'
const COOKIE_MAX_AGE = 31_536_000

/** The two views of the current month. */
export type MonthView = 'releve' | 'rythme'

/** @returns The validated view to render on the server. */
export const getMonthView = createServerFn({ method: 'GET' })
  .handler((): MonthView => getCookie(COOKIE) === 'rythme' ? 'rythme' : 'releve')

/** Persists a validated view for this device. */
export const saveMonthView = createServerFn({ method: 'POST' })
  .validator((data: unknown) => data)
  .handler(({ data }) => {
    if (data !== 'releve' && data !== 'rythme') {
      return false
    }
    setCookie(COOKIE, data, { path: '/', httpOnly: true, sameSite: 'lax', maxAge: COOKIE_MAX_AGE })
    return true
  })
