import { expect } from '@playwright/test'
import { seedMonth, test } from './fixtures.mjs'

test('identifies each transfer account and answers using a new savings account or a real expense', async ({ page, app }) => {
  await seedMonth(app.pool)
  await page.goto('/comptes')
  const questions = page.locator('#virements-a-classer')
  const dialog = page.getByRole('dialog')
  const firstIsPro = (await questions.innerText()).includes('Compte pro')
  await questions.getByRole('button', { name: 'De l’épargne' }).click()
  await expect(dialog.getByText(firstIsPro ? /VIR SEPA FICTIF.*Compte pro/ : /VIR SEPA FICTIF.*Compte perso/)).toBeVisible()
  await dialog.getByRole('button', { name: 'Nouveau compte épargne' }).click()
  await dialog.getByLabel('Nom du compte épargne').fill('Épargne inventée')
  await dialog.getByLabel('Solde en euros').fill('120,25')
  await dialog.getByRole('button', { name: 'Enregistrer le solde' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('button', { name: /Épargne inventée.*120,25/ })).toBeVisible()
  await expect(questions).toContainText('2 sur 2')
  await expect(questions.getByRole('heading', { name: 'À classer' })).toBeFocused()
  await expect(questions).toContainText(firstIsPro ? 'Compte perso' : 'Compte pro')
  await questions.getByRole('button', { name: 'Une dépense', exact: true }).click()
  await expect(questions.getByRole('heading', { name: 'Tout est classé' })).toBeVisible()
})

test('shows the current treatment and savings destination after a stale transfer answer', async ({ page, app }) => {
  const { proTransfer, persoTransfer, today } = await seedMonth(app.pool)
  await app.pool.query("UPDATE transactions SET label = 'CB Achat fictif' WHERE id = $1", [persoTransfer])
  await page.goto('/comptes')
  await page.locator('#virements-a-classer').getByRole('button', { name: 'De l’épargne' }).click()
  await app.pool.query(`
    WITH destination AS (
      INSERT INTO savings_accounts (name, balance_cents, balance_updated_on)
      VALUES ('Destination fictive', 12000, $2) RETURNING id
    )
    INSERT INTO operation_corrections (transaction_id, treatment, savings_account_id, answered_at)
    SELECT $1::uuid, 'savings'::operation_treatment, id, now() FROM destination`, [proTransfer, today])
  await app.pool.query('INSERT INTO budget_revisions (revision) VALUES (1)')
  const dialog = page.getByRole('dialog')
  const expense = dialog.getByRole('button', { name: 'Une vraie dépense' })
  await expense.click()
  await expect(dialog.getByText(/Informations actuelles.*Épargne \(Destination fictive\), hors dépenses/)).toBeVisible()
  await expect(expense).toBeDisabled()
  await dialog.getByRole('button', { name: 'Confirmer et garder ma saisie' }).click()
  await expense.click()
  await expect(dialog).toBeHidden()
})

test('allows negative balance entry after failed sync and returns focus on cancel', async ({ page, app }) => {
  await seedMonth(app.pool)
  await page.goto('/comptes')
  const professional = page.locator('article.account').filter({ has: page.getByRole('heading', { name: /Compte professionnel/ }) })
  const open = professional.getByRole('button', { name: 'Saisir un solde', exact: true })
  const dialog = page.getByRole('dialog')
  await open.click()
  await expect(dialog.getByText(/La synchronisation a échoué/)).toBeVisible()
  await dialog.getByLabel('Solde en euros').fill('-32,19')
  await dialog.getByRole('button', { name: 'Annuler' }).click()
  await expect(open).toBeFocused()
  await open.click()
  await expect(dialog.getByText(/La synchronisation a échoué/)).toBeVisible()
  await dialog.getByLabel('Solde en euros').fill('-32,19')
  await dialog.getByRole('button', { name: 'Enregistrer le solde' }).click()
  await expect(dialog).toBeHidden()
  await expect(professional.getByText(/Solde actualisé/)).toContainText(/[-−]32,19/)
  const { rows } = await app.pool.query('SELECT balance_cents FROM account_balances')
  expect(rows).toEqual([{ balance_cents: -3219 }])
})

test('can unlink a historical income in its account access details and then change the account type', async ({ page, app }) => {
  const { pro } = await seedMonth(app.pool)
  await page.goto('/comptes')
  const card = page.locator('.bank-account-details').filter({ hasText: '0123' })
  if (await card.getByLabel('Type de compte').isHidden()) {
    await card.locator('summary').click()
  }
  await card.getByLabel('Type de compte').selectOption('personal')
  await card.getByRole('button', { name: 'Enregistrer le type' }).click()
  await expect(page.getByText(/Délie d’abord les revenus/)).toBeVisible()
  await expect(card.getByText(/Revenu historique fictif/)).toBeVisible()
  await card.getByRole('button', { name: 'Délier ce revenu' }).click()
  await expect(card.getByRole('button', { name: 'Délier ce revenu' })).toHaveCount(0)
  const { rows } = await app.pool.query("SELECT amount_cents, transaction_id FROM incomes WHERE source = 'Revenu historique fictif'")
  expect(rows).toEqual([{ amount_cents: 70000, transaction_id: null }])
  await card.getByLabel(/Type de compte/).selectOption('personal')
  await card.getByRole('button', { name: 'Enregistrer le type' }).click()
  await expect(card.locator('summary').filter({ hasText: /Compte personnel/ })).toBeVisible()
  const { rows: accounts } = await app.pool.query('SELECT kind FROM accounts WHERE id = $1', [pro])
  expect(accounts).toEqual([{ kind: 'personal' }])
})

test('keeps history collapsed by default and opens a direct filtered view', async ({ page, app }) => {
  const { perso } = await seedMonth(app.pool)
  await page.goto('/comptes')
  const filter = page.getByLabel('Filtrer par compte')
  await expect(filter).toBeHidden()
  await page.getByText('Voir tout l’historique', { exact: true }).click()
  await filter.selectOption(perso)
  await expect(page).toHaveURL(new RegExp(perso))
  await page.reload()
  await expect(filter).toHaveValue(perso)
  const history = page.getByRole('region', { name: 'Historique des opérations' })
  await expect(history.getByText('Prélèvement fictif', { exact: true })).toBeVisible()
  await expect(history.getByText('Crédit fictif', { exact: true })).toHaveCount(0)
})

test('keeps history aligned with the URL when either read fails', async ({ page, app }) => {
  const { perso, today } = await seedMonth(app.pool)
  await app.pool.query(`
    INSERT INTO transactions (account_id, source, status, dedup_key, amount_cents, currency, direction, effective_date, label, first_seen_at)
    SELECT $1::uuid, 'bank', 'booked', 'page-' || n, 100, 'EUR', 'debit', $2::date - n, 'Opération page ' || n, now()
    FROM generate_series(1, 50) AS pages(n)`, [perso, today])
  await page.goto('/comptes')
  const history = page.getByRole('region', { name: 'Historique des opérations' })
  const filter = history.getByLabel('Filtrer par compte')
  await history.getByText('Voir tout l’historique', { exact: true }).click()
  await expect(history.getByText('Crédit fictif', { exact: true })).toBeVisible()
  await app.pool.query('ALTER TABLE budget_months RENAME TO unavailable_budget_months')
  try {
    await filter.selectOption(perso)
    await expect(page.getByText(/Impossible d’actualiser le budget/)).toBeVisible()
    await expect(filter).toHaveValue(perso)
    await expect(history.getByText('Crédit fictif', { exact: true })).toHaveCount(0)
    await expect(history.getByText('Prélèvement fictif', { exact: true })).toBeVisible()
    await app.pool.query('ALTER TABLE sync_runs RENAME TO unavailable_sync_runs')
    try {
      const retryBudget = page.getByRole('button', { name: 'Réessayer', exact: true })
      await retryBudget.click()
      await expect(retryBudget).toBeEnabled()
      await expect(history.getByText('Prélèvement fictif', { exact: true })).toBeVisible()
      await history.getByRole('button', { name: 'Suivante' }).click()
      await expect(page).toHaveURL(/page=2/)
      await expect(history.getByRole('alert')).toContainText('Impossible de charger les données bancaires')
      await expect(history.getByText('Prélèvement fictif', { exact: true })).toHaveCount(0)
    } finally {
      await app.pool.query('ALTER TABLE unavailable_sync_runs RENAME TO sync_runs')
    }
  } finally {
    await app.pool.query('ALTER TABLE unavailable_budget_months RENAME TO budget_months')
  }
  await page.getByRole('button', { name: 'Réessayer les données bancaires' }).click()
  await expect(history.getByText('Page 2 sur 2')).toBeVisible()
  await expect(history.getByText('Opération page 50', { exact: true })).toBeVisible()
  await expect(history.getByText('Prélèvement fictif', { exact: true })).toHaveCount(0)
})

test('marks a cached bank page as stale and recovers without navigation after a bank-only failure', async ({ page, app }) => {
  const { perso } = await seedMonth(app.pool)
  await app.pool.query(`
    INSERT INTO sync_runs (account_id, status, strategy, started_at)
    VALUES ($1, 'running', 'default', now())`, [perso])
  await page.clock.install()
  await page.goto('/comptes?account=' + perso + '&page=1')
  const url = page.url()
  const history = page.getByRole('region', { name: 'Historique des opérations' })
  const cachedRow = history.getByText('Prélèvement fictif', { exact: true })
  const warning = page.getByText(/Les données affichées peuvent être périmées/)
  await expect(cachedRow).toBeVisible()
  await expect(page.getByText(/^Synchronisation en cours\. La page s’actualise/)).toBeVisible()
  await app.pool.query('ALTER TABLE sync_runs RENAME TO unavailable_sync_runs')
  try {
    await page.clock.fastForward(3_100)
    await expect(warning).toBeVisible()
    await expect(cachedRow).toBeVisible()
    await expect(page.getByText(/Impossible d’actualiser le budget/)).toHaveCount(0)
  } finally {
    await app.pool.query('ALTER TABLE unavailable_sync_runs RENAME TO sync_runs')
  }
  await app.pool.query("UPDATE sync_runs SET status = 'succeeded', finished_at = now() WHERE status = 'running'")
  await page.getByRole('button', { name: 'Réessayer les données bancaires' }).click()
  await expect(warning).toHaveCount(0)
  await expect(cachedRow).toBeVisible()
  await expect(page).toHaveURL(url)
})

test('ends the sync polling state even while the budget read fails', async ({ page, app }) => {
  const { pro } = await seedMonth(app.pool)
  await app.pool.query(`
    INSERT INTO sync_runs (account_id, status, strategy, started_at)
    VALUES ($1, 'running', 'default', now())`, [pro])
  await page.clock.install()
  await page.goto('/comptes')
  const syncing = page.getByText(/^Synchronisation en cours\. La page s’actualise/)
  await expect(syncing).toBeVisible()
  await app.pool.query('ALTER TABLE budget_months RENAME TO unavailable_budget_months')
  try {
    await app.pool.query("UPDATE sync_runs SET status = 'succeeded', finished_at = now() WHERE status = 'running'")
    await page.clock.fastForward(3_100)
    await expect(page.getByText(/Impossible d’actualiser le budget/)).toBeVisible()
    await expect(syncing).toBeHidden()
  } finally {
    await app.pool.query('ALTER TABLE unavailable_budget_months RENAME TO budget_months')
  }
})
