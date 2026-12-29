import { useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import type { BudgetCommand } from '@/features/budget/application/budget-command'
import { operationAccount, operationAmount } from '@/features/budget/presentation/account-operation-display'
import { dayLabel, type BudgetDisplay } from '@/features/budget/presentation/budget-display'
import type { useAccountActions } from '@/features/budget/presentation/use-account-actions'
import { realDateProvider } from '@/shared/providers/real-date.provider'

type Model = Pick<ReturnType<typeof useAccountActions>, 'pending' | 'unavailable' | 'syncing' | 'notice' | 'change' | 'open' | 'undo'>
type Answer = NonNullable<BudgetDisplay['questions'][number]['suggestion']>

const EXPENSE = { treatment: 'spending', savingsAccountId: null } satisfies Answer
const OWN_ACCOUNT = { treatment: 'own-account', savingsAccountId: null } satisfies Answer
const REPEAT_POINTER_MS = 500
const REPEAT_POINTER_RADIUS = 13
const QUESTION_DESCRIPTION = 'account-questions-progress account-questions-transfer account-questions-account'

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
  const heading = useRef<HTMLHeadingElement>(null)
  const saving = useRef(false)
  const previousTap = useRef<{ x: number; y: number; until: number } | null>(null)
  const [focus, setFocus] = useState<HTMLButtonElement | 'heading' | null>(null)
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

  useLayoutEffect(() => {
    if (focus && !model.pending) {
      const target = focus !== 'heading' && focus.isConnected && !focus.disabled ? focus : heading.current
      target?.focus({ preventScroll: true })
      setFocus(null)
    }
  }, [focus, model.pending])

  function repeatsTap(event: MouseEvent<HTMLButtonElement>) {
    const tap = previousTap.current
    return event.detail > 0 && tap !== null && realDateProvider.monotonicMs() < tap.until
      && Math.hypot(event.clientX - tap.x, event.clientY - tap.y) <= REPEAT_POINTER_RADIUS
  }

  async function saveAnswer({ event, action, undo }: {
    event: MouseEvent<HTMLButtonElement>; action: () => Promise<boolean> | boolean; undo?: boolean
  }) {
    if (disabled || saving.current || (!undo && repeatsTap(event))) {
      return
    }
    const trigger = event.currentTarget
    const tap = event.detail > 0 ? { x: event.clientX, y: event.clientY } : null
    saving.current = true
    const saved = await action()
    // Measure the repeat window from settlement, including slow writes.
    if (tap) {
      previousTap.current = { ...tap, until: realDateProvider.monotonicMs() + REPEAT_POINTER_MS }
    }
    saving.current = false
    setFocus(saved ? 'heading' : trigger)
  }

  function answer({ event, correction }: { event: MouseEvent<HTMLButtonElement>; correction: Answer }) {
    if (operation) {
      const transactionId = operation.id
      void saveAnswer({ event, action: () => model.change({
        command: { action: 'correct-operation', transactionId, correction }, message: 'Virement classé',
      }) })
    }
  }

  return (
    <section id="virements-a-classer" className="panel budget-block account-classify" aria-labelledby="account-questions-title" tabIndex={-1}>
      <div className="account-classify-heading">
        <h2 id="account-questions-title" ref={heading} tabIndex={-1} aria-describedby={operation ? QUESTION_DESCRIPTION : undefined}>
          {operation ? 'À classer' : 'Tout est classé'}
        </h2>
        {operation && <small id="account-questions-progress">{completed + 1} sur {total}</small>}
      </div>
      {operation ? <>
        <div className="account-classify-progress" aria-hidden="true"><span style={{ inlineSize: `${completed / total * 100}%` }} /></div>
        <div className="account-classify-transfer" id="account-questions-transfer">
          <b>{operation.label ?? 'Virement'}</b><span className="amount-number">{operationAmount(operation)}</span>
        </div>
        <p className="budget-subtle" id="account-questions-account"><small>{dayLabel(operation.effectiveOn)} · {operationAccount(operation)}. Compté comme une dépense en attendant.</small></p>
        <p className="account-classify-question">C’était quoi ?</p>
        <div className="account-classify-choices" key={operation.id} onKeyDown={preventRepeatedAnswer}>
          {suggestion && suggestionLabel && <button type="button" className="account-operation-button account-classify-proposal" disabled={disabled}
            onClick={(event) => { answer({ event, correction: suggestion }) }}>{suggestionLabel}<small>Proposé</small></button>}
          <button type="button" className="account-operation-button" disabled={disabled}
            onClick={(event) => { answer({ event, correction: EXPENSE }) }}>Une dépense</button>
          <button type="button" className="account-operation-button" disabled={disabled}
            onClick={(event) => {
              if (!disabled && !saving.current && !repeatsTap(event)) {
                model.open({ event, target: { type: 'operation', id: operation.id }, focusAfterSave: () => heading.current })
              }
            }}>De l’épargne</button>
          <button type="button" className="account-operation-button" disabled={disabled}
            onClick={(event) => { answer({ event, correction: OWN_ACCOUNT }) }}>Entre mes comptes</button>
        </div>
      </> : <p className="budget-subtle account-classify-empty">Rien d’autre à faire ici ce mois-ci.</p>}
      {undoAvailable && <button type="button" className="account-operation-button account-classify-undo" disabled={disabled}
        onKeyDown={preventRepeatedAnswer} onClick={(event) => { void saveAnswer({ event, action: model.undo, undo: true }) }}>Annuler la dernière réponse</button>}
    </section>
  )
}

function preventRepeatedAnswer(event: KeyboardEvent<HTMLElement>) {
  if (event.repeat && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault()
  }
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
