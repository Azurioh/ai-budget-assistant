import { expect } from '@playwright/test'
import { seedOperations, test } from './fixtures.mjs'

const operations = (page) => page.getByRole('region', { name: /^Opérations/ })

test('paginates a split day and combines the local filters', async ({ page, app }) => {
  const { today, older } = await seedOperations(app.pool)
  await page.goto('/comptes')
  await page.waitForLoadState('networkidle')
  const list = operations(page)
  const rows = list.locator('.account-operation-row')
  const next = list.getByRole('button', { name: 'Suivant' })
  const previous = list.getByRole('button', { name: 'Précédent' })
  const clear = list.getByRole('button', { name: 'Tout effacer' })
  const name = list.getByRole('searchbox', { name: 'Nom' })
  await expect(list.getByText('100 opérations')).toBeVisible()
  await expect(rows).toHaveCount(20)
  await expect(previous).toBeDisabled()
  await expect(list.getByText('Page 1 sur 5')).toBeVisible()
  const day = list.locator('.account-operation-day').filter({ hasText: 'Aujourd’hui' })
  const total = await day.innerText()
  await next.click()
  await expect(list.getByText('Page 2 sur 5')).toBeVisible()
  await expect(day).toHaveText(total, { useInnerText: true })
  for (const number of [3, 4, 5]) {
    await next.click()
    await expect(list.getByText(`Page ${number} sur 5`)).toBeVisible()
  }
  await expect(next).toBeDisabled()
  await name.fill('MARCHE')
  await expect(list.getByText('90 opérations')).toBeVisible()
  await expect(list.getByText('Page 1 sur 5')).toBeVisible()
  await list.getByRole('button', { name: /^Retirer le filtre Nom/ }).click()
  await expect(name).toHaveValue('')

  const minimum = list.getByLabel('Prix minimum (€)')
  const maximum = list.getByLabel('Prix maximum (€)')
  const from = list.getByLabel('Du', { exact: true })
  const to = list.getByLabel('Au', { exact: true })
  await expect(minimum).toBeHidden()
  await list.getByRole('button', { name: 'Prix et date' }).click()
  await minimum.fill('90,00')
  await expect(list.getByRole('button', { name: /Marché fictif 90/ })).toBeVisible()
  await expect(list.getByRole('button', { name: /Marché fictif 89/ })).toHaveCount(0)
  await clear.click()
  await maximum.fill('2,50')
  await expect(list.getByText('3 opérations')).toBeVisible()
  await expect(day).toContainText('0,50')
  await minimum.fill('x')
  await expect(list.getByRole('alert')).toContainText(/prix/i)
  await expect(list.getByText('3 opérations')).toBeVisible()
  await minimum.fill('3')
  await expect(list.getByRole('alert').first()).toContainText(/minimum/i)
  await expect(list.getByText('100 opérations')).toBeVisible()
  await clear.click()
  await from.fill(today)
  if (older !== today) {
    await expect(list.getByText('99 opérations')).toBeVisible()
  }
  await clear.click()
  await to.fill(older)
  if (older !== today) {
    await expect(rows).toHaveCount(1)
    await expect(rows.first()).toContainText('Ancien atelier')
  }
  await clear.click()

  const switcher = list.getByRole('group', { name: 'Type d’opérations' })
  for (const kind of ['Dépenses', 'Entrées', 'Hors dépenses', 'Tout']) {
    const button = switcher.getByRole('button', { name: kind, exact: true })
    await button.click()
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    if (kind === 'Entrées') {
      await expect(rows).toHaveCount(2)
      await expect(day).not.toContainText('dépensés')
      await expect(list.getByRole('button', { name: /Remboursement fictif.*\+/ })).toBeVisible()
    }
    if (kind === 'Hors dépenses') {
      await expect(list.getByRole('button', { name: /Commerce étranger fictif.*Devise étrangère/ })).toBeVisible()
    }
  }

  await name.fill('cAfE eTOILE')
  await minimum.fill('12,50')
  await maximum.fill('12,50')
  await from.fill(today)
  await to.fill(today)
  await switcher.getByRole('button', { name: 'Dépenses', exact: true }).click()
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Café Étoilé')
  await expect(rows.first()).not.toContainText('Dépense')
  if (older !== today) {
    await to.fill(older)
    await expect(list.getByRole('alert').first()).toContainText(/date/i)
    await expect(rows).toHaveCount(1)
  }
  await name.fill('Aucun nom fictif correspondant')
  await expect(list.getByText('Aucune opération ne correspond.')).toBeVisible()
  await clear.click()
  await expect(list.getByText('100 opérations')).toBeVisible()
  await expect(list.getByText('Page 1 sur 5')).toBeVisible()
})

test('asks one transfer at a time and undoes the last answer without resetting the page', async ({ page, app }) => {
  await seedOperations(app.pool)
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.getByRole('link', { name: /2 opérations à classer/ }).click()
  const questions = page.getByRole('region', { name: 'À classer' })
  await expect(page).toHaveURL(/#virements-a-classer$/)
  await expect(questions.getByText('1 sur 2')).toBeVisible()
  await expect(questions.getByRole('button').first()).toHaveText(/Épargne sur Livret Horizon.*Proposé/)
  await expect(questions.getByText('VIR LIVRET HORIZON EXEMPLE', { exact: true })).toHaveCount(1)
  const list = operations(page)
  await list.getByRole('button', { name: 'Dépenses', exact: true }).click()
  await list.getByRole('button', { name: 'Suivant' }).click()
  await questions.getByRole('button', { name: /Épargne sur Livret Horizon/ }).click()
  await expect(questions.getByText('2 sur 2')).toBeVisible()
  await expect(list.getByText('Page 2 sur 5')).toBeVisible()
  await questions.getByRole('button', { name: 'Annuler la dernière réponse' }).click()
  await expect(questions.getByText('1 sur 2')).toBeVisible()
  await expect(list.getByText('Page 2 sur 5')).toBeVisible()
  await questions.getByRole('button', { name: 'Une dépense', exact: true }).click()
  await expect(questions.getByText('2 sur 2')).toBeVisible()
  await questions.getByRole('button', { name: 'Entre mes comptes', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Tout est classé' })).toBeVisible()
  await expect(list.getByText('Page 2 sur 5')).toBeVisible()
})

test('reveals full bank labels as text and edits through the existing dialog', async ({ page, app }) => {
  await seedOperations(app.pool)
  await page.goto('/comptes')
  await page.waitForLoadState('networkidle')
  const list = operations(page)
  const name = list.getByRole('searchbox', { name: 'Nom' })
  await name.fill('Mention fictive')
  const row = list.getByRole('button', { name: /Mention fictive/ })
  await row.click()
  await expect(row).toHaveAttribute('aria-expanded', 'true')
  await expect(list.getByText(/Compte perso · Date bancaire/)).toBeVisible()
  await expect(list.getByText(/Libellé de la banque.*<strong data-fixture="hostile">Mention fictive<\/strong>/)).toBeVisible()
  await expect(page.locator('[data-fixture="hostile"]')).toHaveCount(0)
  const edit = list.getByRole('button', { name: 'Modifier le traitement' })
  await edit.click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: /Un autre de mes comptes/ }).click()
  await expect(dialog).toBeHidden()
  await expect(row).toContainText(/Entre mes comptes|Virement interne/)
  await name.fill('Carte en attente')
  await list.getByRole('button', { name: /Carte en attente fictive.*En attente/ }).click()
  await expect(edit).toHaveCount(0)
  await expect(list.getByText(/Modifiable après comptabilisation/).first()).toBeVisible()
  await name.fill('Commerce étranger')
  await list.getByRole('button', { name: /Commerce étranger fictif.*Devise étrangère/ }).click()
  await expect(edit).toHaveCount(0)
  await expect(list.getByText(/Traitement non modifiable/)).toBeVisible()
  await name.fill('Prélèvement fictif')
  await expect(list.getByRole('button', { name: /Prélèvement fictif.*Lien à confirmer/ })).toBeVisible()
})

const browserState = () => ({
  url: location.href,
  historyLength: history.length,
  historyState: history.state,
  local: { ...localStorage },
  session: { ...sessionStorage },
  cookie: document.cookie,
})

test('keeps every filter out of requests, the URL, history and storage', async ({ page, app }) => {
  const { today, older } = await seedOperations(app.pool)
  await page.goto('/comptes')
  await page.waitForLoadState('networkidle')
  const before = await page.evaluate(browserState)
  const requests = []
  const logs = []
  page.on('request', (request) => { requests.push(request.resourceType()) })
  page.on('console', (message) => { logs.push(message.text()) })
  const list = operations(page)
  await list.getByRole('button', { name: 'Prix et date' }).click()
  const name = list.getByRole('searchbox', { name: 'Nom' })
  await expect(name).toHaveAttribute('autocomplete', 'off')
  await name.fill('marqueur fictif confidentiel')
  for (const [label, value] of [['Prix minimum (€)', '4,32'], ['Prix maximum (€)', '8,76'], ['Du', older], ['Au', today]]) {
    const field = list.getByLabel(label, { exact: true })
    await expect(field).toHaveAttribute('autocomplete', 'off')
    await field.fill(value)
  }
  await list.getByRole('button', { name: 'Hors dépenses', exact: true }).click()
  await expect(list.getByText('Aucune opération ne correspond.')).toBeVisible()
  expect(await page.evaluate(browserState)).toEqual(before)
  expect(requests).toEqual([])
  expect(logs.join('\n')).not.toMatch(/marqueur fictif confidentiel|4,32|8,76/)
})

for (const width of [360, 390, 1440]) {
  test(`keeps operations and equal-size filter choices within ${width}px`, async ({ page, app }) => {
    await seedOperations(app.pool)
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/comptes')
    await page.waitForLoadState('networkidle')
    const list = operations(page)
    await list.getByRole('button', { name: 'Prix et date' }).click()
    await list.getByRole('searchbox', { name: 'Nom' }).fill('Mention fictive')
    await list.getByRole('button', { name: /Mention fictive/ }).click()
    const buttons = list.getByRole('group', { name: 'Type d’opérations' }).getByRole('button')
    const sizes = await buttons.evaluateAll((elements) => elements.map((element) => {
      const rect = element.getBoundingClientRect()
      return { width: rect.width, height: rect.height }
    }))
    expect(sizes).toHaveLength(4)
    for (const size of sizes) {
      expect(size.width).toBeCloseTo(sizes[0].width, 0)
      expect(size.height).toBe(sizes[0].height)
      expect(size.height).toBeGreaterThanOrEqual(44)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  })
}
