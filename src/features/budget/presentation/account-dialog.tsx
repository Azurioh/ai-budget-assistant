import { BudgetDraftReview } from '@/features/budget/presentation/budget-draft-review'
import { useState, type ReactNode } from 'react'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { GlassDialog, GlassDialogContent, GlassDialogTitle } from '@/components/liquid-glass/glass-dialog'
import type { OperationCorrection } from '@/features/budget/domain/budget-records'
import { AccountAmountForm } from '@/features/budget/presentation/account-amount-form'
import { operationAccount, operationAmount, operationNote } from '@/features/budget/presentation/account-operation-display'
import { dayLabel, euros, type BudgetDisplay } from '@/features/budget/presentation/budget-display'
import type { useAccountActions } from '@/features/budget/presentation/use-account-actions'

type Model = ReturnType<typeof useAccountActions>
type Target = NonNullable<Model['editing']>
type Correction = Pick<OperationCorrection, 'treatment' | 'savingsAccountId'>

const COMMON_OPTIONS = [{ treatment: 'own-account', label: 'Un autre de mes comptes' }] as const
const DEBIT_OPTIONS = [
  { treatment: 'spending', label: 'Une vraie dépense' },
  { treatment: 'contribution-payment', label: 'Cotisations, déjà mises de côté' },
  ...COMMON_OPTIONS,
] as const
const CREDIT_OPTIONS = [
  { treatment: 'refund', label: 'Un remboursement' },
  { treatment: 'not-counted', label: 'Hors calcul' },
  ...COMMON_OPTIONS,
] as const

/** @param props Selected account or operation, current data and mutation actions.
 * @returns A focus-managed dialog for Comptes.
 */
export function AccountDialog({ target, budget, model, readNotice }: { target: Target; budget: BudgetDisplay; model: Model; readNotice?: ReactNode }) {
  const [newSavings, setNewSavings] = useState(false)
  const { close, getReturnFocus, error, pending, change, draft } = model
  const blocked = model.unavailable || pending || draft.confirmRequired || draft.waiting
  const operation = target.type === 'operation' ? budget.operations.find(({ id }) => id === target.id) : undefined
  const question = operation && budget.questions.some(({ transactionId }) => transactionId === operation.id)
  const options = question ? [DEBIT_OPTIONS[0], ...COMMON_OPTIONS] : operation?.direction === 'debit' ? DEBIT_OPTIONS : CREDIT_OPTIONS

  function answer(correction: Correction | null) {
    if (operation) {
      void change({ command: { action: 'correct-operation', transactionId: operation.id, correction }, message: 'Traitement enregistré' })
    }
  }

  return (
    <GlassDialog open onOpenChange={(open) => { if (!open) { close() } }}>
      <GlassDialogContent tint={0.86} className="income-dialog accounts-dialog" finalFocus={getReturnFocus}>
        <GlassDialogTitle>{dialogTitle({ target, newSavings, question: question === true })}</GlassDialogTitle>
        {readNotice}
        {target.type !== 'operation' || newSavings
          ? <AccountAmountForm target={target} model={model} blocked={blocked} cancel={newSavings ? () => { setNewSavings(false) } : close} />
          : <div className="operation-choices">
            {operation ? <>
              <p>{operation.label ?? 'Opération bancaire'} · {dayLabel(operation.effectiveOn)} · {operationAccount(operation)} · {operationAmount(operation)}</p>
              {budget.savings.map((account) => <GlassButton key={account.id} className="budget-action" type="button" disabled={blocked}
                onClick={() => { answer({ treatment: 'savings', savingsAccountId: account.id }) }}>Épargne · {account.name}</GlassButton>)}
              {operation.direction === 'debit' && <GlassButton className="budget-action" type="button" disabled={blocked}
                onClick={() => { setNewSavings(true) }}>Nouveau compte épargne</GlassButton>}
              {options.map(({ treatment, label }) => <GlassButton key={treatment} className="budget-action" type="button" disabled={blocked}
                onClick={() => { answer({ treatment, savingsAccountId: null }) }}>{label}</GlassButton>)}
              {!question && <GlassButton className="budget-action" type="button" disabled={blocked || operation.correction === null}
                onClick={() => { answer(null) }}>Revenir au traitement automatique</GlassButton>}
            </> : <p>Cette opération n’est plus disponible. Recharge la page pour actualiser la liste.</p>}
            {pending && <p role="status">Enregistrement…</p>}
            <GlassButton className="budget-action" type="button" disabled={pending} onClick={close}>Annuler</GlassButton>
          </div>}
        {draft.confirmRequired && <BudgetDraftReview month={budget.version.month} details={targetDetails({ target: model.target, savings: budget.savings })}
          confirm={draft.confirm} />}
        {error && <p className="income-error" role="alert">{error}</p>}
      </GlassDialogContent>
    </GlassDialog>
  )
}

function dialogTitle({ target, newSavings, question }: { target: Target; newSavings: boolean; question: boolean }) {
  if (newSavings) {
    return 'Nouveau compte épargne'
  }
  if (target.type === 'balance') {
    return target.account.saved ? 'Corriger le solde' : 'Saisir le solde'
  }
  if (target.type === 'savings') {
    return target.account ? 'Modifier le compte épargne' : 'Ajouter un compte épargne'
  }
  return question ? 'À quoi correspond ce virement ?' : 'Comment compter cette opération ?'
}

function targetDetails({ target, savings }: { target: Model['target']; savings: BudgetDisplay['savings'] }) {
  if (target === 'new') {
    return 'Nouveau compte épargne'
  }
  if (target === null) {
    return 'Cet élément n’est plus dans la liste.'
  }
  if ('saved' in target) {
    return target.saved ? `Solde saisi · ${euros(target.saved.balanceCents)}` : 'Aucun solde saisi'
  }
  if ('name' in target) {
    return `${target.name} · ${euros(target.balanceCents)}`
  }
  return [target.label ?? 'Opération bancaire', operationAmount(target), dayLabel(target.effectiveOn), operationAccount(target), operationNote({ operation: target, savings })].join(' · ')
}
