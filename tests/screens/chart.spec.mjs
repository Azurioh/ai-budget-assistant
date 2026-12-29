import { expect } from '@playwright/test'
import { seedMonth, test } from './fixtures.mjs'

const CHART_SLIDER = 'Jour du mois, rythme des dépenses'
const PACE_LEGEND = 'Si tu dépensais pareil chaque jour'
const SPENDING_TODAY = /340,00\s€ dépensés/
const ZERO_EUROS = /^0,00\s€$/
const VIEWPORTS = [360, 390, 1440]

test.use({ hasTouch: true })

test('reads the same daily points by keyboard, mouse and touch', async ({ page, app }) => {
  const { day } = await seedMonth(app.pool)
  const slider = await openChart(page)
  const chart = page.locator('.month-chart')
  await expect(chart.locator('.chart-current')).toHaveText(await page.locator('.page-amount-copy .amount-number').innerText())
  await expect(chart.locator('.chart-verdict')).toHaveText(/d’avance|de retard/)
  await expect(chart.locator('.chart-pace')).toHaveText(PACE_LEGEND)
  await expect(chart.locator('.chart-today-label')).toHaveText('Aujourd’hui')
  await expect(chart.locator('.sr-only')).toContainText('Rythme régulier aujourd’hui')
  await expect(slider).toHaveAttribute('aria-valuetext', SPENDING_TODAY)

  await slider.press('Home')
  await expect(slider).toHaveAttribute('aria-valuenow', '1')
  await expect(chart.locator('.chart-tip')).toContainText(/1er.+Il restait/)
  await expect(slider).toHaveAttribute('aria-valuetext', /^1er /)
  await slider.press('ArrowRight')
  await expect(slider).toHaveAttribute('aria-valuenow', String(Math.min(2, day)))
  await slider.press('ArrowLeft')
  await expect(slider).toHaveAttribute('aria-valuenow', '1')
  await slider.press('End')
  await expect(slider).toHaveAttribute('aria-valuenow', String(day))

  await slider.scrollIntoViewIfNeeded()
  const firstDay = await chart.locator('.chart-date-tick').first().boundingBox()
  const plot = await slider.boundingBox()
  const x = firstDay.x + firstDay.width / 2
  const y = plot.y + plot.height / 2
  await page.mouse.move(x, y)
  await expect(slider).toHaveAttribute('aria-valuenow', '1')
  await page.mouse.move(0, 0)
  await expect(slider).toHaveAttribute('aria-valuenow', String(day))
  await page.touchscreen.tap(x, y)
  await expect(slider).toHaveAttribute('aria-valuenow', '1')
  await expect(chart.locator('.chart-tip')).toBeVisible()
})

test('fits the labels and keeps the daily bubble above the curve at the supported widths', async ({ page, app }) => {
  await seedMonth(app.pool)
  const slider = await openChart(page)
  for (const width of VIEWPORTS) {
    await page.setViewportSize({ width, height: 900 })
    await slider.press('Home')
    await expect.poll(() => slider.evaluate(layoutProblems)).toEqual([])
  }
})

test('allows vertical touch scrolling across the plot', async ({ page, app }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone', 'Checks the mobile touch gesture')
  await seedMonth(app.pool)
  const slider = await openChart(page)
  await slider.scrollIntoViewIfNeeded()
  const before = await page.evaluate(() => window.scrollY)
  const plot = await slider.boundingBox()
  const x = Math.round(plot.x + plot.width / 2)
  const y = Math.round(plot.y + plot.height - 34)
  const gesture = await page.context().newCDPSession(page)
  try {
    await gesture.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    for (const distance of [21, 55, 89, 144]) {
      await gesture.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - distance }] })
    }
    await gesture.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before)
  } finally {
    await gesture.detach()
  }
})

test('shows a negative remaining amount without a pace when charges exceed sure income', async ({ page, app }) => {
  await seedMonth(app.pool)
  await app.pool.query('UPDATE fixed_charges SET amount_cents = 200000')
  const slider = await openChart(page)
  const chart = page.locator('.month-chart')
  const remaining = await page.locator('.page-amount-copy .amount-number').innerText()
  expect(remaining).toMatch(/^[-−]/)
  await expect(chart.locator('.chart-current')).toHaveText(remaining)
  await expect(slider).toHaveAttribute('aria-valuetext', /Il restait [-−]/)
  await expect(chart.locator('.chart-pace-line, .chart-pace')).toHaveCount(0)
})

test('floors spending at zero when refunds exceed spending and explains the difference', async ({ page, app }) => {
  const { credit } = await seedMonth(app.pool)
  await app.pool.query('DELETE FROM incomes')
  await app.pool.query("INSERT INTO operation_corrections (transaction_id, treatment, answered_at) VALUES ($1, 'refund', now())", [credit])
  const slider = await openChart(page)
  const chart = page.locator('.month-chart')
  await expect(chart.locator('.chart-current')).toHaveText(ZERO_EUROS)
  await expect(chart.locator('.chart-verdict')).toHaveText(/^0\s€ par jour en moyenne$/)
  await expect(chart).toContainText('Les remboursements dépassent les dépenses.')
  await expect(slider).toHaveAttribute('aria-valuetext', /Déjà dépensé 0,00\s€.*[-−]1\s160,00\s€ dépensés/)
  await expect(chart.locator('.chart-pace-line, .chart-pace')).toHaveCount(0)
  await expect.poll(() => slider.evaluate((element) => {
    const zero = element.querySelector('.chart-zero-line').getAttribute('y1')
    return element.querySelector('.chart-dot').getAttribute('cy') === zero
  })).toBe(true)
})

test('retains the empty month message', async ({ page }) => {
  await openChart(page)
  await expect(page.getByText('Ton mois est vide. Ajoute un revenu pour commencer.')).toBeVisible()
  await expect(page.getByRole('slider', { name: CHART_SLIDER })).toHaveCount(0)
})

async function openChart(page) {
  await page.goto('/')
  await page.getByRole('radio', { name: 'Rythme' }).click()
  return page.getByRole('slider', { name: CHART_SLIDER })
}

function layoutProblems(slider) {
  const problems = []
  const svg = slider.querySelector('svg')
  const tip = slider.querySelector('.chart-tip')
  if (!svg || !tip) {
    return ['Missing plot or bubble']
  }
  const labels = [...svg.querySelectorAll('text')].map((label) => label.getBoundingClientRect())
  const bounds = svg.getBoundingClientRect()
  if (labels.some((label) => label.left < bounds.left || label.right > bounds.right)) {
    problems.push('Axis label outside plot')
  }
  if (labels.some((label, index) => labels.slice(index + 1).some((other) =>
    label.left < other.right && label.right > other.left && label.top < other.bottom && label.bottom > other.top))) {
    problems.push('Axis labels overlap')
  }
  if (tip.getBoundingClientRect().bottom >= svg.querySelector('.chart-actual-line').getBoundingClientRect().top) {
    problems.push('Bubble covers the curve')
  }
  if (document.documentElement.scrollWidth > window.innerWidth) {
    problems.push('Page overflows horizontally')
  }
  return problems
}
