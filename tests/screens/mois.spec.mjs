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
  await page.getByRole('tab', { name: 'Revenus' }).click()
  await expect(page).toHaveURL(/\/revenus$/)
  await expect(page.getByRole('heading', { name: 'Revenus', exact: true })).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('tab', { name: 'Mois' })).toHaveAttribute('aria-selected', 'true')
  await expect(curve).toBeVisible()
})

test('all visible links and navigation tabs have at least 44 px of height on all four screens', async ({ page, app }) => {
  await seedMonth(app.pool)
  await page.goto('/')
  for (const section of ['Mois', 'Revenus', 'Charges', 'Comptes']) {
    const tab = page.getByRole('tab', { name: section })
    await tab.click()
    await expect(tab).toHaveAttribute('aria-selected', 'true')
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
  await expect(page.getByText('Ton mois est vide. Ajoute un revenu pour commencer.')).toBeVisible()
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

async function expectTapTargets(page, section) {
  const undersized = await page.locator('a[href]:visible, .section-tab-bar [role="tab"]:visible')
    .evaluateAll((targets) => targets.filter((element) => element.getBoundingClientRect().height < 44)
      .map((element) => ({ label: element.textContent?.trim(), height: element.getBoundingClientRect().height })))
  expect(undersized, section).toEqual([])
}
