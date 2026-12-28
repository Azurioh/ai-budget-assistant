import { Link } from '@tanstack/react-router'
import { operationCountLabel, type BudgetDisplay } from '@/features/budget/presentation/budget-display'

/** @param props The current month and whether to show its matches.
 * @returns Notices for exceptional data and actionable matches.
 */
export function BudgetNotices({ budget, showMatches }: { budget: BudgetDisplay; showMatches?: boolean }) {
  const { calculation, incomes, operations, charges, links } = budget
  const { contributions, otherCurrencyCount, plannedSavingsCents } = calculation
  const incomeMatches = links.some(({ kind }) => kind === 'income')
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
      {showMatches && links.length > 0 && (
        <p>{incomeMatches
          ? <Link className="budget-inline-link" to="/revenus">À confirmer ({links.length})</Link>
          : <strong>À confirmer ({links.length})</strong>}</p>
      )}
    </div>
  )
}

/** @returns The public budget storage error. */
export function BudgetUnavailable() {
  return <main className="budget-page"><h1>Budget indisponible</h1><p role="alert">Impossible de lire le budget pour le moment. Recharge la page pour réessayer.</p></main>
}
