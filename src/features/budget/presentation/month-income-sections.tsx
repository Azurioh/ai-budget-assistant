import type { MouseEvent } from 'react'
import { chargeDate } from '@/features/budget/domain/budget-calendar'
import type { Income } from '@/features/budget/domain/budget-records'
import { dayLabel, euros, type BudgetDisplay } from '@/features/budget/presentation/budget-display'
import { AmountRow } from '@/shared/ui/amount-row'

/** Income row action supplied by the owning screen. */
export type OpenIncome = (params: { event: MouseEvent<HTMLButtonElement>; income: Income }) => void

/** @param props Current snapshot and income action.
 * @returns The upcoming charges and sure income of the month.
 */
export function MonthUpcoming({ budget, open }: { budget: BudgetDisplay; open: OpenIncome }) {
  const upcoming = [
    ...budget.charges.filter((charge) => charge.paidOn === null && chargeDate(charge) > budget.today)
      .map((charge) => ({ id: charge.id, date: chargeDate(charge), name: charge.name, amount: euros(-charge.amountCents), income: null })),
    ...budget.incomes.filter((income) => income.certainty === 'sure' && income.receivedOn === null)
      .map((income) => ({ id: income.id, date: income.expectedOn, name: income.source, amount: `+ ${euros(income.amountCents)}`, income })),
  ].toSorted((a, b) => a.date.localeCompare(b.date))
  return (
    <section className="panel budget-block">
      <h2>D’ici la fin du mois</h2>
      {upcoming.length === 0
        ? <p className="budget-subtle">Rien de prévu d’ici la fin du mois.</p>
        : <ul className="amount-list">{upcoming.map(({ id, date, name, amount, income }) =>
        <AmountRow key={id} name={name} note={dayLabel(date)} value={amount}
          onClick={income ? (event) => { open({ event, income }) } : undefined} />)}</ul>}
    </section>
  )
}

/** @param props Current snapshot and income action.
 * @returns Income excluded from the sure total.
 */
export function MonthMaybe({ budget, open }: { budget: BudgetDisplay; open: OpenIncome }) {
  const emptyNote = budget.incomes.length === 0 ? 'Aucun revenu n’a encore été saisi.' : 'Tous tes revenus du mois sont sûrs.'
  const maybe = budget.incomes.filter(({ certainty }) => certainty !== 'sure')
  return (
    <section className="panel budget-block">
      <h2>Pas encore compté</h2>
      {maybe.length > 0
        ? <ul className="amount-list">{maybe.map((income) =>
          <AmountRow key={income.id} name={income.source} note={income.certainty === 'probable' ? 'Probable' : 'Incertain'}
            value={euros(income.amountCents)} onClick={(event) => { open({ event, income }) }} />)}</ul>
        : <p className="budget-subtle">{emptyNote}</p>}
    </section>
  )
}

/** @param budget The month containing sure income.
 * @returns The contribution estimate if professional sure income is outstanding.
 */
export function estimatedContributionNote(budget: BudgetDisplay) {
  const missingProfessional = budget.incomes.some(({ certainty, accountKind, receivedOn }) =>
    certainty === 'sure' && accountKind === 'professional' && receivedOn === null)
  return missingProfessional
    ? `Cotisations estimées à ${euros(budget.calculation.contributions.estimatedCents)}, pas encore déduites.`
    : null
}

/** @param props Payments already covered by the contribution deduction.
 * @returns A note outside the sum, with each payment's date and amount.
 */
export function ContributionPayments({ payments }: { payments: BudgetDisplay['calculation']['contributionPayments'] }) {
  if (payments.length === 0) {
    return null
  }
  return (
    <div className="contribution-payments budget-subtle">
      <p>Payé à l’URSSAF avec l’argent déjà mis de côté. Ces paiements ne changent pas le reste à dépenser.</p>
      <ul className="amount-list">
        {payments.map(({ id, effectiveOn, amountCents }) =>
          <li key={id}>{dayLabel(effectiveOn)} · {euros(amountCents)}</li>)}
      </ul>
    </div>
  )
}
