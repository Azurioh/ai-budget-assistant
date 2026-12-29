import type { ReactNode } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import { ArrowDown01Icon } from '@hugeicons/core-free-icons'
import { AmountRow } from '@/shared/ui/amount-row'
import { euros, incomeDate, sureIncomeNote, type BudgetDisplay } from '@/features/budget/presentation/budget-display'
import { hasLedgerEntries, ledgerParts } from '@/features/budget/presentation/month-ledger'
import { estimatedContributionNote, MonthMaybe, MonthUpcoming, ContributionPayments, type OpenIncome } from '@/features/budget/presentation/month-income-sections'

/** @param props Current snapshot and income dialog actions.
 * @returns The ledger view of the current month.
 */
export function MonthReleve({ budget, tasks, open }: { budget: BudgetDisplay; tasks: ReactNode; open: OpenIncome }) {
  const { calculation } = budget
  let running = calculation.sureCents
  const parts = ledgerParts(budget).map((part) => {
    running -= part.cents
    return { ...part, running }
  })
  const estimate = estimatedContributionNote(budget)
  const hasEntries = hasLedgerEntries(budget)
  const ledger = (
    <section key="ledger" className="panel panel-main month-ledger" aria-label="Détail du calcul">
      <h2>Le calcul</h2>
      {!hasEntries
        ? <p className="budget-subtle">Aucun montant n’entre encore dans le calcul.</p>
        : <>
            <details>
              <summary className="sure-income-summary">
                <span className="amount-who"><b>Revenus sûrs</b><small>{sureIncomeNote(calculation)}{estimate && <><br />{estimate}</>}</small></span>
                <span className="amount-number">{euros(calculation.sureCents)}</span>
                <HugeiconsIcon icon={ArrowDown01Icon} aria-hidden />
              </summary>
              <ul className="amount-list">{budget.incomes.filter(({ certainty }) => certainty === 'sure').map((income) =>
                <AmountRow key={income.id} name={income.source} note={incomeDate(income)} value={euros(income.amountCents)}
                  onClick={(event) => { open({ event, income }) }} />)}</ul>
            </details>
            {parts.map((part) => (
              <details key={part.id}>
                <summary>
                  <span className="amount-who"><b>{part.name}</b><small>{part.note}</small></span>
                  <span className="amount-number">{euros(-part.cents)}<small>{euros(part.running)}</small></span>
                  <HugeiconsIcon icon={ArrowDown01Icon} aria-hidden />
                </summary>
                <ul className="amount-list">{part.lines.map((line) =>
                  <AmountRow key={line.id} name={line.name} note={line.note} value={euros(line.cents)} />)}</ul>
              </details>
            ))}
            <p className="month-total"><span>Reste à dépenser</span><span className="amount-number">{euros(calculation.remainingCents)}</span></p>
            <ContributionPayments payments={calculation.contributionPayments} />
          </>}
    </section>
  )
  const aside = (
    <div className="budget-column month-aside">
      {tasks}
      <MonthUpcoming budget={budget} open={open} />
      <MonthMaybe budget={budget} open={open} />
    </div>
  )
  return <div className="budget-columns">{ledger}{aside}</div>
}
