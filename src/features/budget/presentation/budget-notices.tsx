import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { operationCountLabel, type BudgetDisplay } from '@/features/budget/presentation/budget-display'

/** @param budget The current month.
 * @returns Notes for an empty month or data outside the normal calculation.
 */
export function BudgetNotices({ budget, showEmpty }: { budget: BudgetDisplay; showEmpty?: boolean }) {
  const { calculation, incomes, operations, charges } = budget
  const { contributions, otherCurrencyCount, plannedSavingsCents } = calculation
  return (
    <div className="budget-notices">
      {showEmpty && incomes.length === 0 && operations.length === 0 && charges.length === 0 && plannedSavingsCents === 0 &&
        <p>Ton mois est vide. Ajoute un revenu pour commencer.</p>}
      {contributions.rateNeedsConfirmation &&
        <p>Taux {contributions.rateYear}, à confirmer pour {contributions.applicableYear}</p>}
      {otherCurrencyCount > 0 &&
        <p>{operationCountLabel(otherCurrencyCount)} en devise étrangère hors calcul.</p>}
    </div>
  )
}

/** @param budget The current month.
 * @returns The transfers and potential matches that need a decision, if any.
 */
export function BudgetTasks({ budget }: { budget: BudgetDisplay }) {
  const { links, questionCount } = budget
  if (questionCount === 0 && links.length === 0) {
    return null
  }
  const incomeMatches = links.filter(({ kind }) => kind === 'income').length
  const chargeMatches = links.length - incomeMatches
  return (
    <section className="panel budget-tasks" aria-label="À faire">
      <h2>À faire</h2>
      <ul className="amount-list">
        {questionCount > 0 && <li>
          <Link className="budget-inline-link account-question-link" to="/comptes" search={{ page: 1 }} hash="virements-a-classer">
            {operationCountLabel(questionCount)} à classer
          </Link>
        </li>}
        {incomeMatches > 0 && <li><Link className="budget-inline-link" to="/revenus">Revenus à confirmer ({incomeMatches})</Link></li>}
        {chargeMatches > 0 && <li><Link className="budget-inline-link" to="/charges">Charges à confirmer ({chargeMatches})</Link></li>}
      </ul>
    </section>
  )
}

/** @param refresh Reads the current route again.
 * @returns The public budget storage error.
 */
export function BudgetUnavailable({ refresh }: { refresh: () => Promise<void> }) {
  return <main className="budget-page"><h1>Budget indisponible</h1><p role="alert">Impossible de lire le budget pour le moment.</p>
    <button className="budget-action" type="button" onClick={() => { void refresh() }}>Réessayer</button>
  </main>
}

/** @param refresh Reads the current budget again without discarding the open form.
 * @returns A retry control for a failed read while a previous view is still visible.
 */
export function BudgetReadNotice({ refresh }: { refresh: () => Promise<void> }) {
  const [retrying, setRetrying] = useState(false)

  async function retry() {
    setRetrying(true)
    try {
      await refresh()
    } catch {
      // Keep the notice and allow another retry.
    } finally {
      setRetrying(false)
    }
  }

  return <div className="dialog-field">
    <p role="status">Impossible d’actualiser le budget. Les modifications sont en pause.</p>
    <button className="budget-action" type="button" disabled={retrying} onClick={() => { void retry() }}>
      {retrying ? 'Actualisation…' : 'Réessayer'}
    </button>
  </div>
}
