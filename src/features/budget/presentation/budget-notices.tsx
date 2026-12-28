import { Link, useRouter } from '@tanstack/react-router'
import { operationCountLabel, type BudgetDisplay } from '@/features/budget/presentation/budget-display'

/** @param props The current month and whether to show its matches.
 * @returns Notices for exceptional data and actionable matches.
 */
export function BudgetNotices({ budget, showMatches }: { budget: BudgetDisplay; showMatches?: boolean }) {
  const { calculation, incomes, operations, charges, links } = budget
  const { contributions, otherCurrencyCount, plannedSavingsCents } = calculation
  const incomeMatches = links.filter(({ kind }) => kind === 'income').length
  const chargeMatches = links.length - incomeMatches
  return (
    <div className="budget-notices">
      {incomes.length === 0 && operations.length === 0 && charges.length === 0 && plannedSavingsCents === 0 &&
        <p>Ton mois est vide. Ajoute un revenu pour commencer.</p>}
      {contributions.rateNeedsConfirmation &&
        <p>Taux {contributions.rateYear}, à confirmer pour {contributions.applicableYear}</p>}
      {otherCurrencyCount > 0 &&
        <p>{operationCountLabel(otherCurrencyCount)} en devise étrangère hors calcul.</p>}
      {showMatches && budget.questionCount > 0 && <p>
        <Link className="budget-inline-link account-question-link" to="/comptes" search={{ page: 1 }} hash="virements-a-classer">
          {operationCountLabel(budget.questionCount)} à classer
        </Link>
      </p>}
      {showMatches && incomeMatches > 0 && <p>
        <Link className="budget-inline-link" to="/revenus">Revenus à confirmer ({incomeMatches})</Link>
      </p>}
      {showMatches && chargeMatches > 0 && <p>
        <Link className="budget-inline-link" to="/charges">Charges à confirmer ({chargeMatches})</Link>
      </p>}
    </div>
  )
}

/** @returns The public budget storage error. */
export function BudgetUnavailable() {
  const router = useRouter()
  return <main className="budget-page"><h1>Budget indisponible</h1><p role="alert">Impossible de lire le budget pour le moment.</p>
    <button className="budget-action" type="button" onClick={() => { void router.invalidate() }}>Réessayer</button>
  </main>
}
