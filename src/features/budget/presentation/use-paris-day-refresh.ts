import { useEffect, useRef } from 'react'

/** @param nextDay The server-calculated next Paris midnight.
 * @param refresh Revalidates the current route in place.
 */
export function useParisDayRefresh({ nextDay, refresh }: { nextDay?: number; refresh: () => Promise<void> }) {
  const refreshRef = useRef(refresh)
  useEffect(() => { refreshRef.current = refresh }, [refresh])

  useEffect(() => {
    if (nextDay === undefined) {
      return
    }
    const deadline = nextDay
    let loading = false
    async function check() {
      if (Date.now() < deadline || loading) {
        return
      }
      loading = true
      try {
        await refreshRef.current()
      } catch {
        // The visibility and page-show events can retry.
      } finally {
        loading = false
      }
    }
    const timer = window.setTimeout(check, Math.max(0, deadline - Date.now()))
    document.addEventListener('visibilitychange', check)
    window.addEventListener('pageshow', check)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('pageshow', check)
    }
  }, [nextDay])
}
