import { useLaptopLayout } from '@/shared/ui/use-laptop-layout'
import type { ReactNode } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import { ArrowDown01Icon } from '@hugeicons/core-free-icons'
import { AmountRow } from '@/shared/ui/amount-row'
import { euros, incomeDate, sureIncomeNote, type BudgetDisplay } from '@/features/budget/presentation/budget-display'
import { hasLedgerEntries, ledgerParts } from '@/features/budget/presentation/month-ledger'
import { estimatedContributionNote, MonthMaybe, MonthUpcoming, type OpenIncome } from '@/features/budget/presentation/month-income-sections'

/** @param props Current snapshot and income dialog actions.
 * @returns The ledger view of the current month.
 */
export function MonthReleve({ budget, overview, open }: { budget: BudgetDisplay; overview: ReactNode; open: OpenIncome }) {
  const { calculation } = budget
  let running = calculation.sureCents
  const parts = ledgerParts(budget).map((part) => {
    running -= part.cents
    return { ...part, running }
  })
  const laptop = useLaptopLayout()
  const estimate = estimatedContributionNote(budget)
  const hasEntries = hasLedgerEntries(budget)
  const ledger = (
    <section key="ledger" className={hasEntries ? 'panel month-ledger' : 'month-ledger'} aria-label="Détail du calcul">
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
          </>}
    </section>
  )
  const aside = (
    <div key="aside" className="month-aside">
      <MonthMaybe budget={budget} open={open} />
      <MonthUpcoming budget={budget} open={open} />
    </div>
  )
  return <div className="month-releve">{laptop ? [overview, aside, ledger] : [overview, ledger, aside]}</div>
}
