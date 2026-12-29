import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const SOURCE = new URL('../../', import.meta.url)
const SCALE = [0, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144]
const LITERALS = new Set(['0', 'auto', ...SCALE.map((value) => `${value}px`)])
const SPACING_DECLARATION = /(?:^|[;{])\s*((?:scroll-)?(?:margin|padding)(?:-[a-z-]+)?|(?:row-|column-)?gap|--space-\d+|--budget-bottom)\s*:\s*([^;}]+)/gm
const SPACING_TOKEN = /^var\((--space-\d+|--budget-bottom)\)$/
const INLINE_SPACING = /(?:\{|,)\s*(?:scroll)?(?:margin|padding|gap|(?:row|column)Gap)(?:[A-Z]\w*)?\s*:/i
const SPACING_UTILITY = /(?:^|\s)(?:[\w-]+:)*-?(?:[mp][xytrblse]?|gap(?:-[xy])?|space-[xy])-\S+/

describe('owned UI spacing', () => {
  it('uses the Fibonacci scale for margins, padding and gaps', () => {
    const failures: string[] = []
    const css: { file: string; property: string; value: string }[] = []
    for (const entry of readdirSync(SOURCE, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile() || entry.parentPath.includes('/components/liquid-glass')) {
        continue
      }
      const file = resolve(entry.parentPath, entry.name)
      if (entry.name.endsWith('.css')) {
        const source = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
        for (const [, property, value] of source.matchAll(SPACING_DECLARATION)) {
          if (property !== undefined && value !== undefined) {
            css.push({ file: entry.name, property, value: value.trim() })
          }
        }
      }
      if (/\.[jt]sx$/.test(entry.name)) {
        const source = readFileSync(file, 'utf8')
        if (INLINE_SPACING.test(source) || [...source.matchAll(/className\s*=\s*["']([^"']+)["']/g)]
          .some(([, classes]) => classes !== undefined && SPACING_UTILITY.test(classes))) {
          failures.push(`${entry.name} must use a stylesheet class for spacing`)
        }
      }
    }
    const tokens = new Set(css.filter(({ property }) => property.startsWith('--')).map(({ property }) => property))
    for (const { file, property, value } of css) {
      if (property.startsWith('--space-')) {
        const size = Number(property.slice('--space-'.length))
        if (!SCALE.includes(size) || value !== `${size}px`) {
          failures.push(`${file}: ${property}: ${value}`)
        }
        continue
      }
      const values = value.replace(/\s*!important$/, '').split(/\s+/)
      if (values.some((part) => !LITERALS.has(part) && !tokens.has(SPACING_TOKEN.exec(part)?.[1] ?? ''))) {
        failures.push(`${file}: ${property}: ${value}`)
      }
    }
    expect(failures).toEqual([])
  })
})
