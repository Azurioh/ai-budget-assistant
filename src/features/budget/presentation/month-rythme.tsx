import type { MouseEventHandler } from 'react'
import { Link } from '@tanstack/react-router'
import { AmountRow } from '@/shared/ui/amount-row'
import { AddIncomeButton } from '@/features/budget/presentation/add-income-button'
import { BudgetNotices } from '@/features/budget/presentation/budget-notices'
import { euros, sureIncomeNote, type BudgetDisplay } from '@/features/budget/presentation/budget-display'
import { MonthChart } from '@/features/budget/presentation/month-chart'
import { ledgerParts } from '@/features/budget/presentation/month-ledger'
import { estimatedContributionNote, MonthMaybe, MonthUpcoming, type OpenIncome } from '@/features/budget/presentation/month-income-sections'

/** @param props Current snapshot and income dialog actions.
 * @returns The pace view with its amount breakdown.
 */
export function MonthRythme({ budget, add, open }: { budget: BudgetDisplay; add: MouseEventHandler<HTMLElement>; open: OpenIncome }) {
  const estimate = estimatedContributionNote(budget)
  const parts = ledgerParts(budget)
  return (
    <div className="month-rythme">
      <div className="month-pace">
        <MonthChart budget={budget} addIncome={<AddIncomeButton onClick={add} />} />
        <div className="month-under-actions">
          <BudgetNotices budget={budget} showMatches />
        </div>
      </div>
      <div className="month-under">
        <MonthUpcoming budget={budget} open={open} />
        <section className="budget-block">
          <h2>D’où vient ce montant</h2>
          <ul className="amount-list">
            <AmountRow wideNote name={<Link className="budget-inline-link" to="/revenus">Revenus sûrs</Link>}
              note={<>{sureIncomeNote(budget.calculation)}{estimate && <><br />{estimate}</>}</>}
              value={euros(budget.calculation.sureCents)} />
            {parts.map((part) => <AmountRow key={part.id}
              name={part.id === 'spending' ? <Link className="budget-inline-link" to="/comptes" search={{ page: 1 }}>{part.name}</Link> : part.name}
              note={part.note} value={euros(-part.cents)} />)}
          </ul>
          {budget.calculation.contributionPayments.length > 0 && <ul className="amount-list">
            {parts.find(({ id }) => id === 'contributions')?.lines.filter(({ id }) => id !== 'received').map((line) =>
              <AmountRow key={line.id} name={line.name} note={line.note} value={euros(line.cents)} />)}
          </ul>}
        </section>
        <MonthMaybe budget={budget} open={open} />
      </div>
    </div>
  )
}
