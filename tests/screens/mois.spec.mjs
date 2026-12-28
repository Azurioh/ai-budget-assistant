import { expect } from '@playwright/test'
import { seedMonth, test } from './fixtures.mjs'

test('renders the ledger and curve and restores the cookie view on SSR and back navigation', async ({ page, app }) => {
  await seedMonth(app.pool)
  await page.goto('/')
  const ledger = page.getByRole('region', { name: 'Détail du calcul' })
  await ledger.locator('summary').filter({ hasText: 'Cotisations' }).click()
  await expect(ledger.getByRole('listitem').filter({ hasText: 'Revenus pro reçus' })).toContainText(/1\s500,00/)
  await expect(page.getByRole('link', { name: 'Revenus à confirmer (1)' })).toHaveAttribute('href', '/revenus')
  await expect(page.getByRole('link', { name: 'Charges à confirmer (1)' })).toHaveAttribute('href', '/charges')
  await page.getByRole('radio', { name: 'Rythme' }).click()
  const curve = page.getByRole('slider', { name: 'Jour du mois, rythme des dépenses' })
  await expect(curve).toHaveAttribute('aria-valuetext', /\S/)
  await expect.poll(async () => (await page.context().cookies()).find(({ name }) => name === 'budget-view')?.value).toBe('rythme')
  const response = await page.request.get(page.url())
  expect(response.ok()).toBe(true)
  expect(await response.text()).toContain('class="month-rythme"')
  await sectionControl(page, 'Revenus').click()
  await expect(page).toHaveURL(/\/revenus$/)
  await expect(page.getByRole('heading', { name: 'Revenus', exact: true })).toBeVisible()
  await page.goBack()
  await expectCurrentSection(page, 'Mois')
  await expect(curve).toBeVisible()
})

test('all visible links and navigation tabs have at least 44 px of height on all four screens', async ({ page, app }) => {
  await seedMonth(app.pool)
  await page.goto('/')
  for (const section of ['Mois', 'Revenus', 'Charges', 'Comptes']) {
    const tab = sectionControl(page, section)
    await tab.click()
    await expectCurrentSection(page, section)
    if (section === 'Mois') {
      await expect(page.getByRole('link', { name: 'Revenus à confirmer (1)' })).toBeVisible()
      await expectTapTargets(page, 'Mois · Relevé')
      await page.getByRole('radio', { name: 'Rythme' }).click()
      await expect(page.getByRole('link', { name: 'Revenus sûrs' })).toBeVisible()
    } else {
      await expect(page.getByRole('heading', { name: section, exact: true })).toBeVisible()
    }
    await expectTapTargets(page, section)
  }
})

test('shows useful empty copy and recovers a failed read by retrying', async ({ page, app }) => {
  await page.goto('/')
  await expect(page.getByText('Aucun montant n’entre encore dans le calcul.')).toBeVisible()
  await app.pool.query('ALTER TABLE budget_months RENAME TO unavailable_budget_months')
  try {
    await page.goto('/charges')
    await expect(page.getByRole('heading', { name: 'Budget indisponible' })).toBeVisible()
  } finally {
    await app.pool.query('ALTER TABLE unavailable_budget_months RENAME TO budget_months')
  }
  await page.getByRole('button', { name: 'Réessayer' }).click()
  await expect(page.getByRole('heading', { name: 'Charges', exact: true })).toBeVisible()
  await expect(page.getByText(/Aucune charge fixe ce mois-ci/)).toBeVisible()
})

test('persists a view selected during a failed budget read across retry and reload', async ({ page, app }) => {
  await seedMonth(app.pool)
  await page.clock.install()
  await page.goto('/')
  await expect(page.getByRole('radio', { name: 'Relevé' })).toBeChecked()
  await app.pool.query('ALTER TABLE budget_months RENAME TO unavailable_budget_months')
  const retry = page.getByRole('button', { name: 'Réessayer' })
  const curve = page.getByRole('slider', { name: 'Jour du mois, rythme des dépenses' })
  try {
    await page.clock.fastForward(26 * 60 * 60 * 1000)
    await expect(retry).toBeVisible()
    await page.getByRole('radio', { name: 'Rythme' }).click()
    await expect(curve).toBeVisible()
  } finally {
    await app.pool.query('ALTER TABLE unavailable_budget_months RENAME TO budget_months')
  }
  await retry.click()
  await expect(retry).toBeHidden()
  await expect(curve).toBeVisible()
  await page.reload()
  await expect(curve).toBeVisible()
})

test('draws actual spending and a zero line without a regular pace', async ({ page, app }) => {
  await seedMonth(app.pool)
  await app.pool.query('DELETE FROM incomes')
  await app.pool.query('DELETE FROM fixed_charges')
  await page.goto('/')
  await expect(page.getByText(/aucun revenu sûr saisi/i)).toBeVisible()
  await page.getByRole('radio', { name: 'Rythme' }).click()
  const curve = page.getByRole('slider', { name: 'Jour du mois, rythme des dépenses' })
  await expect(curve).toHaveAttribute('aria-valuetext', /il reste [-−]/)
  await expect(curve.locator('.chart-today-line')).toHaveCount(1)
  await expect(curve.locator('.chart-zero-line')).toHaveCount(1)
  await expect(curve.locator('path[stroke="var(--chart-line)"]')).toHaveAttribute('d', /M0 [0-9.]+.*V300/)
  await expect(curve.locator('path[stroke="var(--chart-pace)"]')).toHaveCount(0)
  const add = page.getByRole('button', { name: 'Ajouter un revenu' })
  await expect(add).toBeVisible()
  expect((await add.boundingBox()).y - await bottom(page.locator('.month-hero .page-amount'))).toBeGreaterThanOrEqual(13)
  await expect(page.getByText('Rien de prévu d’ici la fin du mois.')).toBeVisible()
  await expect(page.getByText('Aucun revenu n’a encore été saisi.')).toBeVisible()
})

test('aligns the ledger panels on a phone and balances both columns on a laptop', async ({ page, app }) => {
  await seedMonth(app.pool)
  await page.goto('/')
  const ledger = page.getByRole('region', { name: 'Détail du calcul' })
  const aside = page.locator('.month-aside')
  const headings = page.locator('.month-ledger h2, .month-aside h2')
  if (page.viewportSize().width < 1024) {
    await expect(headings).toHaveText(['Le calcul', 'Pas encore compté', 'D’ici la fin du mois'])
    const panels = [ledger, aside.locator('section').first(), aside.locator('section').last()]
    const edges = await Promise.all(panels.map(async (panel) => {
      const { x, width } = await panel.boundingBox()
      return [x, x + width]
    }))
    expect(edges).toEqual([edges[0], edges[0], edges[0]])
    return
  }

  await expect(headings).toHaveText(['Pas encore compté', 'D’ici la fin du mois', 'Le calcul'])
  await expectColumns(aside, ledger)

  await page.getByRole('radio', { name: 'Rythme' }).click()
  await expectColumns(page.locator('.month-pace'), page.locator('.month-under'))

  await sectionControl(page, 'Revenus').click()
  await expect(page.locator('.income-group h2')).toHaveText([/^Probables/, /^Incertains/, /^Sûrs/])
  await expectColumns(page.locator('.income-column').first(), page.locator('.income-column').last())

  await sectionControl(page, 'Charges').click()
  await expect(page.locator('.charges-columns h2')).toHaveText([/^Charges fixes/, /^Épargne prévue/, /^Cotisations/])
  await page.getByText('Modifier mes cotisations', { exact: true }).click()
  expect(await bottom(page.locator('.charges-fixed'))).toBeLessThan((await page.locator('.charges-savings').boundingBox()).y)
  await expectColumns(page.locator('.charges-savings'), page.locator('.charges-contributions'))
})

test('switches navigation at 1024 px and keeps four keyboard-accessible items without horizontal overflow', async ({ page, app }) => {
  await seedMonth(app.pool)
  await page.goto('/')
  for (const width of [360, 390, 768, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const desktop = width >= 1024
    const navigation = page.getByRole(desktop ? 'navigation' : 'tablist', { name: 'Rubriques' })
    await expect(navigation.getByRole(desktop ? 'link' : 'tab')).toHaveText(['Mois', 'Revenus', 'Charges', 'Comptes'])
    await expect(page.getByRole(desktop ? 'tablist' : 'navigation', { name: 'Rubriques' })).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
  }
  await sectionControl(page, 'Charges').press('Enter')
  await expect(page).toHaveURL(/\/charges$/)
  await expectCurrentSection(page, 'Charges')
  await page.setViewportSize({ width: 390, height: 800 })
  await sectionControl(page, 'Comptes').press('Enter')
  await expect(page).toHaveURL(/\/comptes\?page=1$/)
  await expectCurrentSection(page, 'Comptes')
})

test('defaults to light on a dark device and remembers the chosen theme on the server', async ({ page, app }) => {
  await seedMonth(app.pool)
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/')
  const html = page.locator('html')
  const theme = page.getByRole('group', { name: 'Apparence' })
  await expect(html).toHaveAttribute('data-theme', 'light')
  await expect(html).toHaveCSS('color-scheme', 'light')
  await theme.getByRole('button', { name: 'Sombre' }).click()
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await expect(html).toHaveCSS('color-scheme', 'dark')
  const response = await page.request.get(page.url())
  expect(await response.text()).toMatch(/<html[^>]+data-theme="dark"/)
  await page.reload()
  await expect(theme.getByRole('button', { name: 'Sombre' })).toHaveAttribute('aria-pressed', 'true')
  await sectionControl(page, 'Charges').click()
  await expect(page).toHaveURL(/\/charges$/)
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await theme.getByRole('button', { name: 'Clair' }).click()
  await expect(html).toHaveAttribute('data-theme', 'light')
})

function sectionControl(page, name) {
  return page.viewportSize().width >= 1024
    ? page.getByRole('navigation', { name: 'Rubriques' }).getByRole('link', { name })
    : page.getByRole('tab', { name })
}

async function expectCurrentSection(page, name) {
  const desktop = page.viewportSize().width >= 1024
  await expect(sectionControl(page, name)).toHaveAttribute(desktop ? 'aria-current' : 'aria-selected', desktop ? 'page' : 'true')
}

async function expectTapTargets(page, section) {
  const undersized = await page.locator('a[href]:visible, .section-tab-bar [role="tab"]:visible')
    .evaluateAll((targets) => targets.filter((element) => element.getBoundingClientRect().height < 44)
      .map((element) => ({ label: element.textContent?.trim(), height: element.getBoundingClientRect().height })))
  expect(undersized, section).toEqual([])
}

async function bottom(locator) {
  const { y, height } = await locator.boundingBox()
  return y + height
}

async function expectColumns(left, right) {
  await expect(left).toBeVisible()
  await expect(right).toBeVisible()
  expect((await left.boundingBox()).x).toBeLessThan((await right.boundingBox()).x)
  expect(Math.abs(await bottom(left) - await bottom(right))).toBeLessThanOrEqual(250)
}
