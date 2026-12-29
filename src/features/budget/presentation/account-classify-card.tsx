import { useState } from 'react'
import type { BudgetCommand } from '@/features/budget/application/budget-command'
import { operationAccount, operationAmount } from '@/features/budget/presentation/account-operation-display'
import { dayLabel, type BudgetDisplay } from '@/features/budget/presentation/budget-display'
import type { useAccountActions } from '@/features/budget/presentation/use-account-actions'

type Model = Pick<ReturnType<typeof useAccountActions>, 'pending' | 'unavailable' | 'syncing' | 'notice' | 'change' | 'open' | 'undo'>
type Answer = NonNullable<BudgetDisplay['questions'][number]['suggestion']>

const EXPENSE = { treatment: 'spending', savingsAccountId: null } satisfies Answer
const OWN_ACCOUNT = { treatment: 'own-account', savingsAccountId: null } satisfies Answer

/** @param command The existing inverse command behind the accounts undo action.
 * @returns The operation affected by this undo, or null for balance and account changes.
 */
export function operationUndoId(command: BudgetCommand | null | undefined) {
  switch (command?.action) {
    case 'correct-operation':
    case 'undo-savings-answer':
      return command.transactionId
    case 'restore-correction':
      return command.record.transactionId
    default:
      return null
  }
}

/** @param props Current month's transfer questions and existing account actions.
 * @returns One question with progress, quick answers, and the last answer's undo.
 */
export function AccountClassifyCard({ budget, model }: { budget: BudgetDisplay; model: Model }) {
  const [seen, setSeen] = useState(() => new Set(budget.questions.map(({ transactionId }) => transactionId)))
  const unseen = budget.questions.filter(({ transactionId }) => !seen.has(transactionId))
  if (unseen.length > 0) {
    setSeen(new Set([...seen, ...unseen.map(({ transactionId }) => transactionId)]))
  }
  const question = budget.questions[0]
  const operation = question && budget.operations.find(({ id }) => id === question.transactionId)
  const total = seen.size + unseen.length
  const completed = total - budget.questions.length
  const suggestion = question?.suggestion
  const suggestionLabel = suggestionName({ suggestion, savings: budget.savings })
  const undoId = operationUndoId(model.notice?.undo)
  const undoAvailable = undoId !== null && budget.operations.some(({ id }) => id === undoId)
  const disabled = model.unavailable || model.pending || model.syncing !== null

  function answer(correction: Answer) {
    if (operation) {
      void model.change({ command: { action: 'correct-operation', transactionId: operation.id, correction }, message: 'Virement classé' })
    }
  }

  return (
    <section id="virements-a-classer" className="panel budget-block account-classify" aria-labelledby="account-questions-title" tabIndex={-1}>
      {operation ? <>
        <div className="account-classify-heading" aria-live="polite">
          <h2 id="account-questions-title">À classer</h2>
          <small>{completed + 1} sur {total}</small>
        </div>
        <div className="account-classify-progress" aria-hidden="true"><span style={{ inlineSize: `${completed / total * 100}%` }} /></div>
        <div className="account-classify-transfer">
          <b>{operation.label ?? 'Virement'}</b><span className="amount-number">{operationAmount(operation)}</span>
        </div>
        <p className="budget-subtle"><small>{dayLabel(operation.effectiveOn)} · {operationAccount(operation)}. Compté comme une dépense en attendant.</small></p>
        <p className="account-classify-question">C’était quoi ?</p>
        <div className="account-classify-choices">
          {suggestion && suggestionLabel && <button type="button" className="account-operation-button account-classify-proposal" disabled={disabled}
            onClick={() => { answer(suggestion) }}>{suggestionLabel}<small>Proposé</small></button>}
          <button type="button" className="account-operation-button" disabled={disabled} onClick={() => { answer(EXPENSE) }}>Une dépense</button>
          <button type="button" className="account-operation-button" disabled={disabled}
            onClick={(event) => { model.open({ event, target: { type: 'operation', id: operation.id } }) }}>De l’épargne</button>
          <button type="button" className="account-operation-button" disabled={disabled}
            onClick={() => { answer(OWN_ACCOUNT) }}>Entre mes comptes</button>
        </div>
      </> : <div aria-live="polite">
        <h2 id="account-questions-title">Tout est classé</h2>
        <p className="budget-subtle account-classify-empty">Rien d’autre à faire ici ce mois-ci.</p>
      </div>}
      {undoAvailable && <button type="button" className="account-operation-button account-classify-undo" disabled={disabled}
        onClick={model.undo}>Annuler la dernière réponse</button>}
    </section>
  )
}

function suggestionName({ suggestion, savings }: {
  suggestion: BudgetDisplay['questions'][number]['suggestion'] | undefined
  savings: BudgetDisplay['savings']
}) {
  switch (suggestion?.treatment) {
    case 'own-account':
      return 'Entre mes comptes'
    case 'spending':
      return 'Une dépense'
    case 'savings': {
      const account = savings.find(({ id }) => id === suggestion.savingsAccountId)
      return account ? `Épargne sur ${account.name}` : null
    }
    default:
      return null
  }
}
