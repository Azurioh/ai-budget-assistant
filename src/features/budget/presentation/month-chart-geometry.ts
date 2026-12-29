type Point = { x: number; y: number }

const CONTROL_POINT_DIVISOR = 3
const AXIS_INTERVALS = 5
const CENTS_PER_EURO = 100
const EURO_TICK_STEPS = [1, 2, 5, 10]
const AXIS_FORMAT = new Intl.NumberFormat('fr-FR', {
  style: 'currency', currency: 'EUR', maximumFractionDigits: 0,
})
const MIN_AXIS_GUTTER = 55
const AXIS_CHARACTER_WIDTH = 8
const AXIS_GAP = 8
const PLOT_TOP = 89
const SURPLUS_LABEL_SPACE = 34
const PLOT_BOTTOM = 34
const PLOT_RIGHT = 13
const WEEKLY_TICKS = [1, 8, 15, 22]
const LAST_TICK_GAP = 55

/** @param cents The amount in cents.
 * @returns A French euro amount rounded to the nearest euro.
 */
export function chartEuros(cents: number): string {
  return AXIS_FORMAT.format(cents / CENTS_PER_EURO)
}

/** @param points Daily coordinates in increasing x order.
 * @returns An SVG path through every point, monotone between adjacent days.
 */
export function monotonePath(points: readonly Point[]): string {
  const first = points[0]
  if (!first) {
    return ''
  }
  const slopes = points.slice(1).map((right, index) => {
    const left = points[index]
    return (right.y - left.y) / (right.x - left.x)
  })
  const tangents = points.map((_, index) => tangent({ before: slopes[index - 1], after: slopes[index] }))
  let path = `M${first.x},${first.y}`
  for (let index = 1; index < points.length; index++) {
    const left = points[index - 1]
    const right = points[index]
    const offset = (right.x - left.x) / CONTROL_POINT_DIVISOR
    path += `C${left.x + offset},${left.y + tangents[index - 1] * offset} `
      + `${right.x - offset},${right.y - tangents[index] * offset} ${right.x},${right.y}`
  }
  return path
}

function tangent({ before, after }: { before: number | undefined; after: number | undefined }) {
  if (before === undefined || after === undefined) {
    return before ?? after ?? 0
  }
  // The harmonic mean preserves direction without overshooting; extrema stay flat.
  if (before * after <= 0) {
    return 0
  }
  return 2 * before * after / (before + after)
}

/** @param params The rendered dimensions, month length and visible values in cents.
 * @returns Plot bounds, labels and matching day/value coordinate transforms.
 */
export function chartGeometry(params: { width: number; height: number; monthDays: number; values: readonly number[]; hasRefundSurplus?: boolean }) {
  const { width, height, monthDays, values, hasRefundSurplus } = params
  const low = Math.min(0, ...values)
  const high = Math.max(0, ...values)
  const target = Math.max(1, (high - low) / AXIS_INTERVALS / CENTS_PER_EURO)
  const magnitude = 10 ** Math.floor(Math.log10(target))
  const step = Math.round((EURO_TICK_STEPS.find((size) => size * magnitude >= target) ?? 10) * magnitude * CENTS_PER_EURO)
  const first = Math.floor(low / step)
  const last = Math.max(first + 1, Math.ceil(high / step))
  const ticks = Array.from({ length: last - first + 1 }, (_, index) => {
    const cents = (first + index) * step
    return { cents, label: chartEuros(cents) }
  })
  const longestLabel = Math.max(...ticks.map(({ label }) => label.length))
  const left = Math.max(MIN_AXIS_GUTTER, longestLabel * AXIS_CHARACTER_WIDTH + AXIS_GAP)
  const right = Math.max(left + 1, width - PLOT_RIGHT)
  const floor = height - PLOT_BOTTOM
  const top = PLOT_TOP + (hasRefundSurplus ? SURPLUS_LABEL_SPACE : 0)
  const x = (day: number) => left + day / monthDays * (right - left)
  const y = (cents: number) => floor - (cents / step - first) / (last - first) * (floor - top)
  const dayAt = (offset: number) => Math.round((offset - left) / (right - left) * monthDays)
  const dateTicks = [...WEEKLY_TICKS.filter((day) => right - x(day) >= LAST_TICK_GAP), monthDays]
  return { left, right, top, floor, x, y, dayAt, ticks, dateTicks, axisGap: AXIS_GAP }
}
