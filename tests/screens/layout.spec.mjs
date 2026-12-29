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
