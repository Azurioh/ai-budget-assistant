import { expect } from '@playwright/test'
import { seedMonth, test } from './fixtures.mjs'

const SECTIONS = ['Mois', 'Revenus', 'Charges', 'Comptes']
const LAPTOP_WIDTHS = [1024, 1280, 1440, 1728, 1920]
const SHORT_PAGE_HEIGHT = 3400
const LONG_PAGE_STYLE = '.app-content::after { display: block; content: ""; height: 100vh; }'

test.use({ launchOptions: { args: ['--disable-webgl', '--disable-features=OverlayScrollbar,OverlayScrollbars'], ignoreDefaultArgs: ['--hide-scrollbars'] } })

test('keeps tabs aligned on laptops with short and long pages', async ({ page, app }, info) => {
  const scrollbar = info.project.name === 'desktop' ? 'classic' : 'overlay'
  await seedMonth(app.pool)
  await page.goto('/')
  await page.addStyleTag({ content: `::-webkit-scrollbar { width: ${scrollbar === 'classic' ? 15 : 0}px; }` })
  const extra = await page.addStyleTag({ content: '/* Scroll fixture */' })
  const nav = page.getByRole('navigation', { name: 'Rubriques' })
  for (const width of LAPTOP_WIDTHS) {
    await page.setViewportSize({ width, height: SHORT_PAGE_HEIGHT })
    const expected = await alignment(page)
    for (const section of SECTIONS) {
      await nav.getByRole('link', { name: section }).click()
      await expect(nav.getByRole('link', { name: section })).toHaveAttribute('aria-current', 'page')
      await extra.evaluate((element) => { element.textContent = '' })
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight - innerHeight),
        { message: `${section} at ${width} px (${scrollbar}) must fit without scrolling` }).toBe(0)
      expect(await alignment(page), `${section} at ${width} px, short`).toEqual(expected)
      await extra.evaluate((element, css) => { element.textContent = css }, LONG_PAGE_STYLE)
      expect(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight)).toBe(true)
      expect(await page.evaluate(() => innerWidth - document.documentElement.clientWidth)).toBe(scrollbar === 'classic' ? 15 : 0)
      expect(await alignment(page), `${section} at ${width} px, long`).toEqual(expected)
    }
    await extra.evaluate((element) => { element.textContent = '' })
    const history = page.getByText('Voir tout l’historique', { exact: true })
    await history.scrollIntoViewIfNeeded()
    await history.click()
    await expect(page.locator('.bank-history')).toHaveAttribute('open', '')
    expect(await alignment(page)).toEqual(expected)
    await history.click()
    await expect(page.locator('.bank-history')).not.toHaveAttribute('open')
    expect(await alignment(page)).toEqual(expected)
    await nav.getByRole('link', { name: 'Revenus' }).click()
    await extra.evaluate((element, css) => { element.textContent = css }, LONG_PAGE_STYLE)
    await page.getByRole('button', { name: 'Ajouter un revenu' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    expect(await alignment(page)).toEqual(expected)
    await dialog.getByRole('button', { name: 'Fermer', exact: true }).click()
    await expect(dialog).toBeHidden()
    expect(await alignment(page)).toEqual(expected)
    await extra.evaluate((element) => { element.textContent = '' })
  }
})

test('gives both theme and month choices equally wide, centered targets', async ({ page, app }) => {
  await seedMonth(app.pool)
  await page.goto('/')
  const theme = page.getByRole('group', { name: 'Apparence' }).getByRole('button')
  const view = page.getByRole('radio')
  for (const choices of [theme, view]) {
    const bounds = await choices.evaluateAll((elements) => elements.map((element) => {
      const { width, height } = element.getBoundingClientRect()
      const range = document.createRange()
      range.selectNodeContents(element)
      const text = range.getBoundingClientRect()
      return { width, height, center: text.left + text.width / 2 - element.getBoundingClientRect().left - width / 2 }
    }))
    expect(bounds).toHaveLength(2)
    expect(bounds[0].width).toBeCloseTo(bounds[1].width, 0)
    for (const { height, center } of bounds) {
      expect(height).toBeGreaterThanOrEqual(44)
      expect(Math.abs(center)).toBeLessThan(1)
    }
  }
})

async function alignment(page) {
  return page.evaluate(() => {
    const rail = document.querySelector('.app-rail').getBoundingClientRect()
    const title = document.querySelector('main h1').getBoundingClientRect()
    const content = document.querySelector('.app-content').getBoundingClientRect()
    return [rail.left, rail.top, rail.width, title.left, title.top + window.scrollY, content.right]
  })
}

test('aligns content under the shared header and groups each heading with its content', async ({ page, app }) => {
  await seedMonth(app.pool)
  const laptop = page.viewportSize().width >= 1024
  await page.goto('/')
  const views = [
    { name: 'Relevé', left: 'Le calcul', right: ['À faire', 'D’ici la fin du mois', 'Pas encore compté'] },
    { name: 'Rythme', left: 'Le rythme du mois', right: ['À faire', 'D’où vient ce montant', 'D’ici la fin du mois', 'Pas encore compté'] },
    { name: 'Revenus', path: '/revenus', left: /^Sûrs/, right: [/^Probables/, /^Incertains/, 'Pas encore reçus le mois dernier'] },
    { name: 'Charges', path: '/charges', left: /^Charges fixes/, right: [/^Épargne prévue/, /^Cotisations/] },
    { name: 'Comptes', path: '/comptes', left: 'Comptes courants', right: [/^Opérations/] },
  ]
  for (const { name, path, left, right } of views) {
    if (path) {
      await page.goto(path)
    } else {
      if (name === 'Rythme') {
        await page.getByRole('radio', { name }).click()
      }
      await expect(page.getByRole('radio', { name })).toBeChecked()
    }
    const header = page.locator('main .page-amount')
    const columns = page.locator('main .budget-columns')
    const first = columns.locator(':scope > *').first()
    const second = columns.locator(':scope > *').last()
    await expect(first.getByRole('heading', { name: left })).toBeVisible()
    const following = laptop || path ? right : right.slice(1)
    await expect(second.getByRole('heading', { level: 2 })).toHaveText(following)

    const layout = await columns.evaluate((element) => {
      const headerBounds = document.querySelector('main .page-amount').getBoundingClientRect()
      const [leftBounds, rightBounds] = Array.from(element.children, (column) => column.getBoundingClientRect())
      const sections = Array.from(element.querySelectorAll('section'))
      const sectionGaps = Array.from(element.querySelectorAll('.budget-column')).flatMap((column) =>
        Array.from(column.children).slice(1).map((section) =>
          section.getBoundingClientRect().top - section.previousElementSibling.getBoundingClientRect().bottom))
      const range = document.createRange()
      const textEdge = (container) => {
        const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT)
        for (let text = walker.nextNode(); text; text = walker.nextNode()) {
          if (text.textContent.trim()) {
            range.selectNodeContents(text)
            const box = range.getBoundingClientRect()
            if (box.height > 0) {
              return box
            }
          }
        }
        return container.getBoundingClientRect()
      }
      return {
        gap: leftBounds.top - headerBounds.bottom,
        left: [leftBounds.left, leftBounds.right, leftBounds.top, leftBounds.bottom],
        right: [rightBounds.left, rightBounds.right, rightBounds.top, rightBounds.bottom],
        sectionGap: sectionGaps.length > 0 ? Math.min(...sectionGaps) : null,
        headings: sections.flatMap((section) => {
          const heading = section.querySelector(':scope > h2')
          const content = heading?.nextElementSibling
          if (!content || section.classList.contains('month-chart')) {
            return []
          }
          return [{ title: heading.textContent, gap: textEdge(content).top - textEdge(heading).bottom }]
        }),
      }
    })
    if (laptop) {
      expect(layout.gap, name).toBeCloseTo(55, 0)
      expect(layout.left[2], name).toBeCloseTo(layout.right[2], 0)
    } else {
      expect(layout.left.slice(0, 2), name).toEqual(layout.right.slice(0, 2))
      expect(layout.right[2] - layout.left[3], name).toBeCloseTo(34, 0)
      if (!path) {
        const action = await header.getByRole('button', { name: 'Ajouter un revenu' }).boundingBox()
        const amount = await header.locator('.page-amount-copy').boundingBox()
        const switcher = await header.locator('.month-bar').boundingBox()
        const tasks = await page.getByRole('region', { name: 'À faire' }).boundingBox()
        expect(action.y - amount.y - amount.height).toBeCloseTo(21, 0)
        expect(switcher.y - action.y - action.height).toBeCloseTo(21, 0)
        expect(tasks.y - switcher.y - switcher.height).toBeCloseTo(34, 0)
        expect(layout.left[2] - tasks.y - tasks.height).toBeCloseTo(34, 0)
      }
    }
    if (layout.sectionGap !== null) {
      expect(layout.sectionGap, name).toBeGreaterThanOrEqual(34)
    }
    for (const heading of layout.headings) {
      expect(heading.gap, heading.title).toBeGreaterThanOrEqual(0)
      expect(heading.gap, heading.title).toBeLessThan(layout.sectionGap ?? 34)
    }
  }
})

test('lines up the savings track with the exact field and keeps Rythme rows uniform', async ({ page, app }) => {
  await seedMonth(app.pool)
  await page.goto('/charges')
  const track = await page.locator('.charges-slider [data-slot="slider-track"]').boundingBox()
  const field = await page.getByLabel('Montant exact en euros').boundingBox()
  expect(track.x).toBeCloseTo(field.x, 0)
  expect(track.x + track.width).toBeCloseTo(field.x + field.width, 0)
  await page.goto('/')
  await page.getByRole('radio', { name: 'Rythme' }).click()
  const rows = page.locator('.month-breakdown .amount-row')
  await expect(rows.first()).toBeVisible()
  const sizes = await rows.evaluateAll((elements) => elements.map((row) => row.getBoundingClientRect().height))
  expect(sizes.length).toBeGreaterThan(1)
  expect(Math.min(...sizes)).toBeGreaterThanOrEqual(44)
  expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1)
})
