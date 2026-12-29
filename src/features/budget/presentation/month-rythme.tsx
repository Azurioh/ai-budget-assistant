import type { ReactNode } from 'react'
import { AmountRow } from '@/shared/ui/amount-row'
import { euros, sureIncomeNote, type BudgetDisplay } from '@/features/budget/presentation/budget-display'
import { MonthChart } from '@/features/budget/presentation/month-chart'
import { hasLedgerEntries, ledgerParts } from '@/features/budget/presentation/month-ledger'
import { estimatedContributionNote, MonthMaybe, MonthUpcoming, type OpenIncome } from '@/features/budget/presentation/month-income-sections'

/** @param props Current snapshot and income dialog actions.
 * @returns The pace view with its amount breakdown.
 */
export function MonthRythme({ budget, tasks, open }: { budget: BudgetDisplay; tasks: ReactNode; open: OpenIncome }) {
  const estimate = estimatedContributionNote(budget)
  const parts = ledgerParts(budget)
  return (
    <div className="budget-columns month-rythme">
      <MonthChart budget={budget} />
      <div className="budget-column">
        {tasks}
        <section className="budget-block month-breakdown">
          <h2>D’où vient ce montant</h2>
          {hasLedgerEntries(budget) ? <ul className="amount-list">
            <AmountRow name="Revenus sûrs" link={{ to: '/revenus' }}
              note={<>{sureIncomeNote(budget.calculation)}{estimate && <><br />{estimate}</>}</>}
              value={euros(budget.calculation.sureCents)} />
            {parts.map((part) => <AmountRow key={part.id}
              name={part.name} link={part.id === 'spending' ? { to: '/comptes', search: { page: 1 } } : undefined}
              note={part.note} value={euros(-part.cents)} />)}
          </ul> : <p className="budget-subtle">Aucun montant n’entre encore dans le calcul.</p>}
          {budget.calculation.contributionPayments.length > 0 && <ul className="amount-list">
            {parts.find(({ id }) => id === 'contributions')?.lines.filter(({ id }) => id !== 'received').map((line) =>
              <AmountRow key={line.id} name={line.name} note={line.note} value={euros(line.cents)} />)}
          </ul>}
        </section>
        <MonthUpcoming budget={budget} open={open} />
        <MonthMaybe budget={budget} open={open} />
      </div>
    </div>
  )
}
