import { describe, expect, it } from 'vitest'
import { chartGeometry, monotonePath } from '@/features/budget/presentation/month-chart-geometry'

describe('monotone daily curve', () => {
  it('supports a single point', () => {
    expect(monotonePath([{ x: 7, y: -3 }])).toBe('M7,-3')
  })

  it.each([
    [6, 6, 2, 2, 2],
    [10, 4, 7, -3, -9, -4],
    [-1, -2, -100, -102],
  ].map((values) => ({ values })))('passes through $values without overshoot', ({ values }) => {
    const points = values.map((y, index) => ({ x: index * 10, y }))
    const [start, ...segments] = monotonePath(points).split('C')
    expect(start).toBe(`M0,${values[0]}`)
    expect(segments).toHaveLength(points.length - 1)

    for (const [index, segment] of segments.entries()) {
      const [x1, y1, x2, y2, x3, y3] = segment.split(/[ ,]+/).map(Number)
      const from = points[index]
      const to = points[index + 1]
      expect({ x: x3, y: y3 }).toEqual(to)
      expect(x1).toBeGreaterThan(from.x)
      expect(x2).toBeGreaterThan(x1)
      expect(x3).toBeGreaterThan(x2)
      let previous = from.y
      for (let sample = 1; sample <= 20; sample++) {
        const t = sample / 20
        const u = 1 - t
        const y = u ** 3 * from.y + 3 * u ** 2 * t * y1 + 3 * u * t ** 2 * y2 + t ** 3 * y3
        expect(y).toBeGreaterThanOrEqual(Math.min(from.y, to.y) - 1e-8)
        expect(y).toBeLessThanOrEqual(Math.max(from.y, to.y) + 1e-8)
        expect((y - previous) * Math.sign(to.y - from.y)).toBeGreaterThanOrEqual(-1e-8)
        previous = y
      }
    }
  })
})

describe('date axis', () => {
  it('keeps space for the last date at a narrow width', () => {
    const dimensions = { width: 274, height: 375, values: [240_000, 20_024] }
    expect(chartGeometry({ ...dimensions, monthDays: 31 }).dateTicks).toEqual([1, 8, 15, 22, 31])
    expect(chartGeometry({ ...dimensions, monthDays: 28 }).dateTicks).toEqual([1, 8, 15, 28])
  })
})

describe('euro axis', () => {
  it.each([{ values: [0, 1200] }, { values: [-1200, 0] }, { values: [-600, 600] }])(
    'uses exact and distinct whole-euro labels for $values', ({ values }) => {
      const { ticks } = chartGeometry({ width: 274, height: 375, monthDays: 31, values })
      const labels = ticks.map(({ label }) => label)
      expect(ticks.every(({ cents, label }) => cents % 100 === 0 && Number(label.replace(/[\s€]/g, '')) === cents / 100)).toBe(true)
      expect(new Set(labels).size).toBe(labels.length)
    },
  )
})
