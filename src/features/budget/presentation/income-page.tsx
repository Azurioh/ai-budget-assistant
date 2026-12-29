import { useLaptopLayout } from '@/shared/ui/use-laptop-layout'
import { PageAmount } from '@/shared/ui/page-amount'
import type { MouseEventHandler } from 'react'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { AddIncomeButton } from '@/features/budget/presentation/add-income-button'
import { dayLabel, euros, incomeDate, monthLabel, sureIncomeNote, type BudgetDisplay } from '@/features/budget/presentation/budget-display'
import { BudgetNotices } from '@/features/budget/presentation/budget-notices'
import { estimatedContributionNote, type OpenIncome } from '@/features/budget/presentation/month-income-sections'
import { AmountRow } from '@/shared/ui/amount-row'

const GROUPS = [
  { certainty: 'sure', name: 'Sûrs', note: 'Comptés dans ton reste à dépenser', total: 'sureCents' },
  { certainty: 'probable', name: 'Probables', note: 'Affichés, pas comptés', total: 'probableCents' },
  { certainty: 'uncertain', name: 'Incertains', note: 'Affichés, pas comptés', total: 'uncertainCents' },
] as const

/** @param props Current snapshot and available income actions.
 * @returns The grouped income overview and previous-month carryover.
 */
export function IncomePage({ budget, add, open, report, pending }: {
  budget: BudgetDisplay
  add: MouseEventHandler<HTMLElement>
  open: OpenIncome
  report: (id: string) => void
  pending: boolean
}) {
  const laptop = useLaptopLayout()
  const { calculation } = budget
  const estimate = estimatedContributionNote(budget)
  const suggested = new Set(budget.links.filter(({ kind }) => kind === 'income').map(({ recordId }) => recordId))
  const overview = (
    <PageAmount title="Revenus" amount={euros(calculation.sureCents)} actions={<AddIncomeButton onClick={add} />}>
      <p>Revenus sûrs · {monthLabel(budget.settings.month)} · {sureIncomeNote(calculation)}</p>
      {estimate && <p>{estimate}</p>}
      <p>Reste à dépenser <strong className="amount-number">{euros(calculation.remainingCents)}</strong></p>
      <BudgetNotices budget={budget} showEmpty />
    </PageAmount>
  )
  const [sure, probable, uncertain] = GROUPS.map(({ certainty, name, note, total }) => {
    const incomes = budget.incomes.filter((income) => income.certainty === certainty)
    return (
      <section className={certainty === 'sure' ? 'panel panel-main budget-block income-group' : 'panel budget-block income-group'} key={certainty}>
        <h2>{name}<span className="amount-number">{euros(calculation[total])}</span></h2>
        {incomes.length > 0 && <p className="budget-subtle section-note">{note}</p>}
        {incomes.length > 0
          ? <ul className="amount-list">{incomes.map((income) =>
            <AmountRow key={income.id} name={income.source} value={euros(income.amountCents)}
              note={<>{incomeDate(income)}, compte {income.accountKind === 'professional' ? 'pro' : 'perso'}
                {suggested.has(income.id) && <><br />À confirmer</>}</>}
              onClick={(event) => { open({ event, income }) }} />)}</ul>
          : <p className="budget-subtle">Aucun revenu dans cette catégorie.</p>}
      </section>
    )
  })
  const previous = (
    <section key="previous" className="panel budget-block">
      <h2>Pas encore reçus le mois dernier</h2>
      {budget.previousUnreceived.length === 0 ? <p className="budget-subtle">Aucun revenu en attente du mois dernier.</p> : <ul className="amount-list">
        {budget.previousUnreceived.map((income) => (
          <li className="income-report" key={income.id}>
            <span className="amount-who"><b>{income.source}</b><small>Attendu le {dayLabel(income.expectedOn)}</small></span>
            <span className="amount-number">{euros(income.amountCents)}</span>
            <GlassButton type="button" className="budget-action" disabled={pending}
              aria-label={`Reporter ${income.source}`} onClick={() => { report(income.id) }}>Reporter</GlassButton>
          </li>
        ))}
      </ul>}
    </section>
  )
  return (
    <div className="budget-page income-page">
      {overview}
      <div className="budget-columns">
        <div className="budget-column">{sure}{laptop && previous}</div>
        <div className="budget-column">{probable}{uncertain}{!laptop && previous}</div>
      </div>
    </div>
  )
}
