import { useCreationKey } from '@/features/budget/presentation/use-creation-key'
import { useId, useState, type FormEvent } from 'react'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { GlassDialogFooter } from '@/components/liquid-glass/glass-dialog'
import type { BudgetCommand } from '@/features/budget/application/budget-command'
import type { SavingsAccount } from '@/features/budget/domain/budget-records'
import { editableEuros, typedBalanceEuros, typedEuros } from '@/features/budget/presentation/typed-euros'
import type { useAccountActions } from '@/features/budget/presentation/use-account-actions'
import { DialogField } from '@/shared/ui/dialog-field'

const MAX_NAME_LENGTH = 120
type Model = ReturnType<typeof useAccountActions>
type Balance = Extract<NonNullable<Model['editing']>, { type: 'balance' }>
type Target = Balance | { type: 'savings'; account: SavingsAccount | null } | { type: 'operation'; id: string }

/** @param props Dialog target, account actions and form cancellation.
 * @returns The form for a balance, a savings account or a new account with its transfer answer.
 */
export function AccountAmountForm({ target, model, blocked, cancel }: { target: Target; model: Model; blocked: boolean; cancel: () => void }) {
  const creationKey = useCreationKey()
  const { pending, change } = model
  const validationId = useId()
  const [validation, setValidation] = useState<{ field: 'name' | 'amount'; message: string } | null>(null)
  const savingsAccount = target.type === 'savings' ? target.account : null
  const amount = savingsAccount?.balanceCents
  const canSave = target.type !== 'balance' || target.reference !== null

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (blocked) {
      return
    }
    const form = new FormData(event.currentTarget)
    const amountSchema = target.type === 'balance' ? typedBalanceEuros : typedEuros
    const result = amountSchema.safeParse(form.get('amount'))
    if (!result.success) {
      setValidation({ field: 'amount', message: 'Saisis un montant en euros avec au plus deux décimales.' })
      return
    }
    const balanceCents = result.data
    if (target.type === 'balance') {
      if (target.reference) {
        setValidation(null)
        void change({ command: { action: 'save-balance', accountId: target.account.id, balanceCents, referenceSyncAt: target.reference }, message: 'Solde enregistré' })
      }
      return
    }
    const name = String(form.get('name') ?? '').trim()
    if (name.length === 0 || name.length > MAX_NAME_LENGTH) {
      setValidation({ field: 'name', message: 'Saisis un nom de compte de 1 à 120 caractères.' })
      return
    }
    const fields = { name, balanceCents }
    const command: BudgetCommand = target.type === 'operation'
      ? { action: 'create-savings-answer', transactionId: target.id, fields }
      : { action: 'save-savings', id: target.account?.id, fields }
    setValidation(null)
    void change({ command, creationKey: savingsAccount ? undefined : creationKey(), message: target.type === 'operation' ? 'Compte ajouté et virement classé' : 'Compte épargne enregistré' })
  }

  return (
    <form method="post" className="income-form" noValidate onSubmit={submit}>
      <fieldset className="income-form-fields" disabled={pending}>
        {target.type === 'balance'
          ? <p className="budget-subtle">Saisis le solde comptabilisé affiché par ta banque, sans les opérations en attente.</p>
          : <DialogField label="Nom du compte épargne">
            <input name="name" required maxLength={MAX_NAME_LENGTH} autoComplete="off"
              defaultValue={savingsAccount?.name}
              aria-invalid={validation?.field === 'name' || undefined}
              aria-describedby={validation?.field === 'name' ? validationId : undefined} />
          </DialogField>}
        {target.type === 'balance' && target.syncFailed && <p role="status">
          La synchronisation a échoué. Les opérations reçues plus tard pourront être à vérifier.
        </p>}
        {!canSave && <p>Une première synchronisation réussie est nécessaire pour enregistrer ce solde.</p>}
        <DialogField label="Solde en euros">
          <input name="amount" required inputMode={target.type === 'balance' ? 'text' : 'decimal'} autoComplete="off"
            defaultValue={amount === undefined ? '' : editableEuros(amount)}
            aria-invalid={validation?.field === 'amount' || undefined}
            aria-describedby={validation?.field === 'amount' ? validationId : undefined} />
        </DialogField>
        {savingsAccount && <GlassButton type="button" className="budget-action income-delete" disabled={blocked}
          onClick={() => { void change({ command: { action: 'delete-savings', id: savingsAccount.id }, message: 'Compte épargne supprimé' }) }}>
          Supprimer ce compte épargne
        </GlassButton>}
      </fieldset>
      {validation && <p id={validationId} className="income-error" role="alert">{validation.message}</p>}
      <GlassDialogFooter className="income-dialog-footer">
        <GlassButton type="button" className="budget-action" disabled={pending} onClick={cancel}>Annuler</GlassButton>
        <GlassButton type="submit" className="budget-primary" material="tinted" disabled={blocked || !canSave}>
          {pending ? 'Enregistrement…' : 'Enregistrer le solde'}
        </GlassButton>
      </GlassDialogFooter>
    </form>
  )
}
