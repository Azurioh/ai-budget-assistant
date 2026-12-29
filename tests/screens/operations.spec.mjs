import { expect } from '@playwright/test'
import { seedOperations, setMonotonicTime, test } from './fixtures.mjs'
import { FIXTURE_INSTANT } from './fixture-instant.mjs'

const operations = (page) => page.getByRole('region', { name: /^Opérations/ })
const hostileRow = (list) => list.locator('.account-operation-list').getByRole('button', { name: /Mention fictive/ })
const SERVER_FUNCTIONS = '**/_serverFn/**'
const TRANSFER_LABEL = 'VIR LIVRET HORIZON EXEMPLE'

test.use({ fixedClock: true })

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
  expect(await page.evaluate(() => new Date().toISOString())).toBe(FIXTURE_INSTANT)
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
  await expect(list.getByText('99 opérations')).toBeVisible()
  await clear.click()
  await to.fill(older)
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Ancien atelier')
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
  await to.fill(older)
  await expect(list.getByRole('alert').first()).toContainText(/date/i)
  await expect(rows).toHaveCount(1)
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
  const heading = questions.getByRole('heading', { name: 'À classer' })
  const initialDescription = await questions.locator('.account-classify-transfer').innerText()
  const firstIsPro = (await questions.locator('#account-questions-account').innerText()).includes('Compte pro')
  await expect(questions.getByRole('button').first()).toHaveText(/Épargne sur Livret Horizon.*Proposé/)
  await expect(questions.getByText(TRANSFER_LABEL, { exact: true })).toHaveCount(1)
  const list = operations(page)
  await list.getByRole('button', { name: 'Dépenses', exact: true }).click()
  await list.getByRole('button', { name: 'Suivant' }).click()
  await setMonotonicTime({ page, milliseconds: 1000 })
  await questions.getByRole('button', { name: /Épargne sur Livret Horizon/ }).click()
  await expect(questions.getByText('2 sur 2')).toBeVisible()
  await expect(heading).toBeFocused()
  await expect(heading).toHaveAccessibleDescription(new RegExp(`2 sur 2.*${TRANSFER_LABEL}.*120,00.*${firstIsPro ? 'Compte perso' : 'Compte pro'}`))
  await expect(list.getByText('Page 2 sur 5')).toBeVisible()
  await questions.getByRole('button', { name: 'Annuler la dernière réponse' }).click()
  await expect(questions.getByText('1 sur 2')).toBeVisible()
  await expect(heading).toBeFocused()
  await expect(questions.locator('.account-classify-transfer')).toHaveText(initialDescription, { useInnerText: true })
  await expect(heading).toHaveAccessibleDescription(new RegExp(`1 sur 2.*${TRANSFER_LABEL}.*120,00.*${firstIsPro ? 'Compte pro' : 'Compte perso'}`))
  await expect(list.getByText('Page 2 sur 5')).toBeVisible()
  await setMonotonicTime({ page, milliseconds: 1500 })
  await questions.getByRole('button', { name: 'Une dépense', exact: true }).click()
  await expect(questions.getByText('2 sur 2')).toBeVisible()
  await questions.getByRole('button', { name: 'Entre mes comptes', exact: true }).press('Enter')
  await expect(page.getByRole('heading', { name: 'Tout est classé' })).toBeFocused()
  await expect(list.getByText('Page 2 sur 5')).toBeVisible()
})

for (const timing of ['immediate', 'delayed', 'failed']) {
  test(`keeps repeat pointer answers on the original transfer when the save is ${timing}`, async ({ page, app }) => {
    const { proTransfer, persoTransfer } = await seedOperations(app.pool)
    await page.goto('/comptes')
    await page.waitForLoadState('networkidle')
    const questions = page.getByRole('region', { name: 'À classer' })
    const answer = questions.getByRole('button', { name: 'Une dépense', exact: true })
    const otherAnswer = questions.getByRole('button', { name: 'Entre mes comptes', exact: true })
    const account = await questions.locator('#account-questions-account').innerText()
    const firstId = account.includes('Compte pro') ? proTransfer : persoTransfer
    const release = Promise.withResolvers()
    let writes = 0
    await page.route(SERVER_FUNCTIONS, async (route) => {
      if (route.request().method() === 'POST') {
        writes++
        if (writes === 1 && timing !== 'immediate') {
          await release.promise
          if (timing === 'failed') {
            await route.abort()
            return
          }
        }
      }
      await route.continue()
    })
    await setMonotonicTime({ page, milliseconds: 1000 })
    const position = { x: 45, y: 22 }
    await answer.click({ position })
    if (timing !== 'immediate') {
      try {
        await expect(answer).toBeDisabled()
        // More than the double-tap window elapses while the write is still in flight.
        await setMonotonicTime({ page, milliseconds: 3000 })
        await answer.dispatchEvent('click', { detail: 1 })
      } finally {
        release.resolve()
      }
    }

    if (timing === 'failed') {
      await expect(answer).toBeFocused()
      await expect(questions.getByText('1 sur 2')).toBeVisible()
    } else {
      await expect(questions.getByText('2 sur 2')).toBeVisible()
      await expect(questions.getByRole('heading')).toBeFocused()
    }
    await page.waitForLoadState('networkidle')
    const corrections = await app.pool.query("SELECT transaction_id FROM operation_corrections WHERE treatment = 'spending'")
    expect(writes).toBe(1)
    expect(corrections.rows).toEqual(timing === 'failed' ? [] : [{ transaction_id: firstId }])

    if (timing === 'failed') {
      await answer.click({ position })
      await expect(questions.getByText('2 sur 2')).toBeVisible()
    } else {
      const lastTap = timing === 'immediate' ? 1000 : 3000
      await setMonotonicTime({ page, milliseconds: lastTap + 150 })
      await answer.click({ position: { x: position.x + 20, y: position.y } })
      await otherAnswer.click()
      await page.waitForLoadState('networkidle')
      expect(writes).toBe(1)
      await expect(questions.getByText('2 sur 2')).toBeVisible()
      await setMonotonicTime({ page, milliseconds: lastTap + 500 })
      await otherAnswer.click()
      await expect(page.getByRole('heading', { name: 'Tout est classé' })).toBeFocused()
    }
    expect(writes).toBe(2)
  })
}

test('blocks a repeated pointer answer after a stale refusal refreshes to another transfer', async ({ page, app }) => {
  const { proTransfer, persoTransfer } = await seedOperations(app.pool)
  await page.goto('/comptes')
  await page.waitForLoadState('networkidle')
  const questions = page.getByRole('region', { name: 'À classer' })
  const answer = questions.getByRole('button', { name: 'Une dépense', exact: true })
  const account = await questions.locator('#account-questions-account').innerText()
  const firstIsPro = account.includes('Compte pro')
  const firstId = firstIsPro ? proTransfer : persoTransfer
  const secondId = firstIsPro ? persoTransfer : proTransfer

  const otherTab = await page.context().newPage()
  try {
    await otherTab.clock.setFixedTime(FIXTURE_INSTANT)
    await otherTab.goto('/comptes')
    await otherTab.waitForLoadState('networkidle')
    const otherQuestions = otherTab.getByRole('region', { name: 'À classer' })
    await expect(otherQuestions.locator('#account-questions-account')).toHaveText(account)
    await otherQuestions.getByRole('button', { name: 'Entre mes comptes', exact: true }).click()
    await expect(otherQuestions.getByText('2 sur 2')).toBeVisible()
  } finally {
    await otherTab.close()
  }

  let writes = 0
  await page.route(SERVER_FUNCTIONS, async (route) => {
    if (route.request().method() === 'POST') {
      writes++
    }
    await route.continue()
  })
  await setMonotonicTime({ page, milliseconds: 1000 })
  const position = { x: 45, y: 22 }
  await answer.click({ position })
  await expect(questions.getByText('2 sur 2')).toBeVisible()
  await expect(questions.getByRole('heading')).toBeFocused()
  await setMonotonicTime({ page, milliseconds: 1150 })
  await answer.click({ position })
  await page.waitForLoadState('networkidle')
  expect(writes).toBe(1)
  await expect(questions.getByText('2 sur 2')).toBeVisible()
  await setMonotonicTime({ page, milliseconds: 1500 })
  await answer.click({ position })
  await expect(page.getByRole('heading', { name: 'Tout est classé', exact: true })).toBeFocused()
  const { rows } = await app.pool.query('SELECT transaction_id, treatment FROM operation_corrections')
  expect(rows).toEqual(expect.arrayContaining([
    { transaction_id: firstId, treatment: 'own-account' },
    { transaction_id: secondId, treatment: 'spending' },
  ]))
  expect(writes).toBe(2)
})

test('reveals full bank labels as text and edits through the existing dialog', async ({ page, app }) => {
  await seedOperations(app.pool)
  await page.goto('/comptes')
  await page.waitForLoadState('networkidle')
  const list = operations(page)
  const name = list.getByRole('searchbox', { name: 'Nom' })
  await name.fill('Mention fictive')
  const row = hostileRow(list)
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
    await hostileRow(list).click()
    const transfer = page.locator('.account-classify-transfer')
    await expect(transfer.locator('b')).toHaveText(TRANSFER_LABEL)
    const transferLayout = await transfer.evaluate((element) => {
      const label = element.querySelector('b')
      const amount = element.querySelector('.amount-number')
      const range = document.createRange()
      range.selectNodeContents(label)
      const labelBox = label.getBoundingClientRect()
      const parentBox = element.getBoundingClientRect()
      const amountBox = amount.getBoundingClientRect()
      return {
        lines: range.getClientRects().length,
        labelFits: label.scrollWidth <= label.clientWidth,
        amountFits: amount.scrollWidth <= amount.clientWidth && amountBox.left >= labelBox.right && amountBox.right <= parentBox.right,
      }
    })
    if (width <= 390) {
      expect(transferLayout.lines).toBeGreaterThan(1)
    }
    expect(transferLayout.labelFits).toBe(true)
    expect(transferLayout.amountFits).toBe(true)
    expect(await hostileRow(list).locator('.account-operation-name').evaluate((label) => getComputedStyle(label).whiteSpace)).toBe('nowrap')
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
