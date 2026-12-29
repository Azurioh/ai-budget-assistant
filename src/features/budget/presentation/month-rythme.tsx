import type { ReactNode } from 'react'
import { AmountRow } from '@/shared/ui/amount-row'
import { euros, sureIncomeNote, type BudgetDisplay } from '@/features/budget/presentation/budget-display'
import { MonthChart } from '@/features/budget/presentation/month-chart'
import { hasLedgerEntries, ledgerParts } from '@/features/budget/presentation/month-ledger'
import { estimatedContributionNote, MonthMaybe, MonthUpcoming, ContributionPayments, type OpenIncome } from '@/features/budget/presentation/month-income-sections'

/** @param props Current snapshot and income dialog actions.
 * @returns The pace view with its amount breakdown.
 */
export function MonthRythme({ budget, tasks, open, laptop }: { budget: BudgetDisplay; tasks: ReactNode; open: OpenIncome; laptop: boolean }) {
  const estimate = estimatedContributionNote(budget)
  const parts = ledgerParts(budget)
  const shortLists = <><MonthUpcoming budget={budget} open={open} /><MonthMaybe budget={budget} open={open} /></>
  return (
    <div className="budget-columns month-rythme">
      <div className="budget-column">
        <MonthChart budget={budget} />
        {laptop && shortLists}
      </div>
      <div className="budget-column">
        {tasks}
        <section className="panel budget-block month-breakdown">
          <h2>D’où vient ce montant</h2>
          {hasLedgerEntries(budget) ? <><ul className="amount-list">
            <AmountRow name="Revenus sûrs" link={{ to: '/revenus' }}
              note={<>{sureIncomeNote(budget.calculation)}{estimate && <><br />{estimate}</>}</>}
              value={euros(budget.calculation.sureCents)} />
            {parts.map((part) => <AmountRow key={part.id}
              name={part.name} link={part.id === 'spending' ? { to: '/comptes', search: { page: 1 } } : undefined}
              note={part.note} value={euros(-part.cents)} />)}
          </ul>
            <p className="month-total"><span>Reste à dépenser</span><span className="amount-number">{euros(budget.calculation.remainingCents)}</span></p>
            <ContributionPayments payments={budget.calculation.contributionPayments} />
          </> : <p className="budget-subtle">Aucun montant n’entre encore dans le calcul.</p>}
        </section>
        {!laptop && shortLists}
      </div>
    </div>
  )
}
