const parisCalendar = new Intl.DateTimeFormat('fr-CA', {
  timeZone: 'Europe/Paris',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/** Gets the civil date in Paris, including the applicable daylight saving offset.
 * @param instant A clock instant.
 * @returns A YYYY-MM-DD date.
 */
export function parisDate(instant: Date): string {
  return parisCalendar.format(instant)
}

const SEARCH_WINDOW_MS = 26 * 60 * 60 * 1_000

/** @param instant A clock instant.
 * @returns The epoch milliseconds of the next Paris midnight.
 */
export function nextParisDay(instant: Date): number {
  const day = parisDate(instant)
  let start = +instant
  let end = start + SEARCH_WINDOW_MS
  const probe = new Date(start)
  while (end - start > 1) {
    const middle = Math.floor((start + end) / 2)
    probe.setTime(middle)
    if (parisDate(probe) === day) {
      start = middle
    } else {
      end = middle
    }
  }
  return end
}
