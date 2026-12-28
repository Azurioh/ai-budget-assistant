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
