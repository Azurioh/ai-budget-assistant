import { useId, useRef, useState } from 'react'
import { shiftDay } from '@/features/budget/domain/budget-calendar'
import type { TreatedOperation } from '@/features/budget/domain/treat-operations'
import { canEditOperation, operationAccount, operationAmount, operationNote, operationTag } from '@/features/budget/presentation/account-operation-display'
import { AccountOperationFilters } from '@/features/budget/presentation/account-operation-filters'
import { dayLabel, euros, monthPhrase, operationCountLabel, type BudgetDisplay } from '@/features/budget/presentation/budget-display'
import { EMPTY_OPERATION_FILTERS, monthOperations, type OperationFilters } from '@/features/budget/presentation/month-operations'
import type { useAccountActions } from '@/features/budget/presentation/use-account-actions'

type Model = Pick<ReturnType<typeof useAccountActions>, 'unavailable' | 'pending' | 'syncing' | 'open'>

/** @param props Current budget data and its existing edit action.
 * @returns The month-only, locally filtered operations with expandable details.
 */
export function AccountOperations({ budget, model }: { budget: BudgetDisplay; model: Model }) {
  const { operations, today, settings, savings } = budget
  const [filters, setFilters] = useState<OperationFilters>(EMPTY_OPERATION_FILTERS)
  const [page, setPage] = useState(1)
  const [open, setOpen] = useState<string | null>(null)
  const list = useRef<HTMLDivElement>(null)
  const month = settings.month
  const result = monthOperations({ operations, today, month, page, filters })
  if (page !== result.page) {
    setPage(result.page)
    setOpen(null)
  }
  const links = new Set(budget.links.map(({ transactionId }) => transactionId))
  const yesterday = shiftDay({ date: today, days: -1 })

  function changeFilters(next: OperationFilters) {
    setPage(1)
    setOpen(null)
    setFilters(next)
  }

  function goToPage(next: number) {
    setPage(next)
    setOpen(null)
    list.current?.focus({ preventScroll: true })
    list.current?.scrollIntoView({ block: 'start' })
  }

  return (
    <section className="panel budget-block accounts-month" aria-labelledby="accounts-month">
      <h2 id="accounts-month">Opérations {monthPhrase(month)}</h2>
      <p className="budget-subtle account-operation-count" role="status">{operationCountLabel(result.count)}</p>
      <AccountOperationFilters filters={filters} result={result} month={month} onChange={changeFilters} />
      <div className="account-operation-list" tabIndex={-1} ref={list} aria-label="Opérations de la page">
        {result.days.map(({ date, rows, spendingCents }) => <div key={date}>
          <div className="account-operation-day">
            <h3>{operationDay({ date, today, yesterday })}</h3>
            {spendingCents > 0 && <span>{euros(spendingCents)} dépensés</span>}
          </div>
          <ul>{rows.map((operation) => <OperationRow key={operation.id} operation={operation} model={model}
            savings={savings} suggestedLink={links.has(operation.id)} expanded={open === operation.id}
            onToggle={() => { setOpen(open === operation.id ? null : operation.id) }} />)}</ul>
        </div>)}
        {result.count === 0 && <p className="budget-subtle account-operation-empty">{operations.length === 0
          ? 'Aucune opération ce mois-ci. Synchronise tes comptes pour afficher leurs opérations.'
          : 'Aucune opération ne correspond.'}</p>}
      </div>
      {result.pageCount > 1 && <nav className="account-operation-pages" aria-label="Pages des opérations">
        <button type="button" className="account-operation-button" disabled={result.page === 1}
          onClick={() => { goToPage(result.page - 1) }}>Précédent</button>
        <span aria-live="polite">Page {result.page} sur {result.pageCount}</span>
        <button type="button" className="account-operation-button" disabled={result.page === result.pageCount}
          onClick={() => { goToPage(result.page + 1) }}>Suivant</button>
      </nav>}
    </section>
  )
}

function OperationRow({ operation, model, savings, suggestedLink, expanded, onToggle }: {
  operation: TreatedOperation
  model: Model
  savings: BudgetDisplay['savings']
  suggestedLink: boolean
  expanded: boolean
  onToggle: () => void
}) {
  const id = useId()
  const label = operation.label ?? 'Opération bancaire'
  const tag = operationTag({ operation, suggestedLink })
  const amount = operationAmount(operation)
  return <li>
    <button type="button" className="account-operation-row" aria-expanded={expanded} aria-controls={id} onClick={onToggle}>
      <span className="account-operation-name">{label}</span>
      {tag && <span className="account-operation-tag">{tag}</span>}
      <b className="amount-number">{operation.direction === 'credit' ? '+' : ''}{amount}</b>
    </button>
    <div id={id} className="account-operation-detail" hidden={!expanded}>
      {expanded && <>
        <p>{operationAccount(operation)} · Date bancaire {dayLabel(operation.effectiveOn)}</p>
        <p>{operationNote({ operation, savings })}</p>
        <p>Libellé de la banque : {operation.label ?? 'non communiqué'}</p>
        {canEditOperation(operation) && <button type="button" className="account-operation-button"
          disabled={model.unavailable || model.pending || model.syncing !== null}
          onClick={(event) => { model.open({ event, target: { type: 'operation', id: operation.id } }) }}>Modifier le traitement</button>}
      </>}
    </div>
  </li>
}

function operationDay({ date, today, yesterday }: { date: string; today: string; yesterday: string }) {
  if (date === today) {
    return 'Aujourd’hui'
  }
  return date === yesterday ? 'Hier' : dayLabel(date)
}
