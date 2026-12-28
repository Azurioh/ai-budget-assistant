import { GlassButton } from '@/components/liquid-glass/glass-button'
import { operationAccount, operationAmount, operationNote } from '@/features/budget/presentation/account-operation-display'
import { dayLabel, euros, monthLabel, operationCountLabel, type BudgetDisplay } from '@/features/budget/presentation/budget-display'
import type { useAccountActions } from '@/features/budget/presentation/use-account-actions'
import { AmountRow } from '@/shared/ui/amount-row'

type Model = ReturnType<typeof useAccountActions>
type SectionProps = { budget: BudgetDisplay; model: Pick<Model, 'unavailable' | 'pending' | 'syncing' | 'open' | 'change'> }

/** @param props Account data and its actions.
 * @returns The independently typed savings balances and their total.
 */
export function SavingsAccounts({ budget, model }: SectionProps) {
  const { savings } = budget
  const total = savings.reduce((sum, account) => sum + account.balanceCents, 0)
  return (
    <section className="budget-block accounts-savings" aria-labelledby="accounts-savings">
      <h2 id="accounts-savings">Épargne <span className="amount-number">{euros(total)}</span></h2>
      <p className="budget-subtle">Soldes saisis à la main, hors du reste à dépenser.</p>
      {savings.length > 0 && <ul className="amount-list">{savings.map((account) =>
        <AmountRow key={account.id} name={account.name} note={`Saisi le ${dayLabel(account.balanceUpdatedOn)} · Modifier`}
          value={euros(account.balanceCents)} onClick={(event) => { model.open({ event, target: { type: 'savings', account } }) }} />)}</ul>}
      <GlassButton className="budget-action" type="button" disabled={model.unavailable || model.pending || model.syncing !== null}
        onClick={(event) => { model.open({ event, target: { type: 'savings', account: null } }) }}>Ajouter un compte épargne</GlassButton>
    </section>
  )
}

/** @param props Current month operations and actions.
 * @returns Transfer questions followed by the treatments of the month's other operations.
 */
export function MonthlyAccountOperations({ budget, model }: SectionProps) {
  const operations = budget.operations.toSorted((a, b) => b.effectiveOn.localeCompare(a.effectiveOn))
  const questions = new Map(budget.questions.map((question) => [question.transactionId, question]))
  const matches = new Set(budget.links.map(({ transactionId }) => transactionId))
  return (
    <section className="budget-block accounts-month" aria-labelledby="accounts-month">
      <h2 id="accounts-month">Opérations · {monthLabel(budget.settings.month)}</h2>
      {budget.questionCount > 0 && <>
        <p><a className="budget-inline-link account-question-link" href="#virements-a-classer">
          {operationCountLabel(budget.questionCount)} à classer
        </a></p>
        <section id="virements-a-classer" className="account-questions" aria-labelledby="account-questions-title" tabIndex={-1}>
          <h3 id="account-questions-title">Virements à classer</h3>
          <ul className="amount-list">
            {operations.filter(({ id }) => questions.has(id)).map((operation) => {
              const suggestion = questions.get(operation.id)?.suggestion
              const name = suggestionName({ suggestion, savings: budget.savings })
              return <li key={operation.id} className="account-question">
                <div className="amount-row">
                  <span className="amount-who"><b>{operation.label ?? 'Virement'}</b><small>
                    {dayLabel(operation.effectiveOn)} · {operationAccount(operation)} · {operationNote({ operation, savings: budget.savings })}
                  </small></span>
                  <span className="amount-number">{operationAmount(operation)}</span>
                </div>
                <div className="account-question-actions">
                  {suggestion && name && <GlassButton type="button" className="budget-action" disabled={model.unavailable || model.pending || model.syncing !== null}
                    onClick={() => { void model.change({ command: { action: 'correct-operation', transactionId: operation.id, correction: suggestion }, message: 'Virement classé' }) }}>
                    Confirmer la suggestion · {name}
                  </GlassButton>}
                  <GlassButton type="button" className="budget-action" disabled={model.unavailable || model.pending || model.syncing !== null}
                    onClick={(event) => { model.open({ event, target: { type: 'operation', id: operation.id } }) }}>
                    {suggestion && name ? 'Choisir une autre réponse' : 'À quoi correspond ce virement ?'}
                  </GlassButton>
                </div>
              </li>
            })}
          </ul>
        </section>
      </>}
      {operations.length === 0 && <p>Aucune opération ce mois-ci. Synchronise tes comptes pour afficher leurs opérations.</p>}
      <ul className="amount-list">
        {operations.filter(({ id }) => !questions.has(id)).map((operation) => {
          const canEdit = operation.status === 'booked' && !operation.linked && operation.currency === 'EUR'
          const suggested = matches.has(operation.id) ? ' · Lien à confirmer' : ''
          const name = operation.label ?? 'Opération bancaire'
          return <AmountRow key={operation.id} name={name}
            actionLabel={canEdit ? `Modifier le traitement · ${name} · ${operationAccount(operation)}` : undefined}
            note={`${dayLabel(operation.effectiveOn)} · ${operationAccount(operation)} · ${operationNote({ operation, savings: budget.savings })}${suggested}`}
            value={operationAmount(operation)}
            onClick={canEdit ? (event) => { model.open({ event, target: { type: 'operation', id: operation.id } }) } : undefined} />
        })}
      </ul>
    </section>
  )
}

function suggestionName({ suggestion, savings }: {
  suggestion: BudgetDisplay['questions'][number]['suggestion'] | undefined
  savings: BudgetDisplay['savings']
}) {
  switch (suggestion?.treatment) {
    case 'own-account':
      return 'Un autre de mes comptes'
    case 'spending':
      return 'Une vraie dépense'
    case 'savings':
      return savings.find(({ id }) => id === suggestion.savingsAccountId)?.name
    default:
      return undefined
  }
}
