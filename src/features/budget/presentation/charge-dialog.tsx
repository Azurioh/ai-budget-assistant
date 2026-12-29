import { BudgetDraftReview } from '@/features/budget/presentation/budget-draft-review'
import { operationAccount } from '@/features/budget/presentation/account-operation-display'
import { hasUnsavedFields, SAVE_BEFORE_LINK } from '@/features/budget/presentation/has-unsaved-fields'
import { useCreationKey } from '@/features/budget/presentation/use-creation-key'
import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { GlassDialog, GlassDialogContent, GlassDialogFooter, GlassDialogTitle } from '@/components/liquid-glass/glass-dialog'
import type { FixedCharge } from '@/features/budget/domain/budget-records'
import { dayLabel, euros, type BudgetDisplay } from '@/features/budget/presentation/budget-display'
import { buildChargeSave } from '@/features/budget/presentation/charge-form'
import { editableEuros } from '@/features/budget/presentation/typed-euros'
import type { useChargeActions } from '@/features/budget/presentation/use-charge-actions'
import { DialogField } from '@/shared/ui/dialog-field'

/** @param props Current snapshot, selected charge and write actions.
 * @returns The add or edit dialog with payment and bank-link actions.
 */
export function ChargeDialog({ budget, charge, model, readNotice }: {
  budget: BudgetDisplay
  charge: FixedCharge | null
  readNotice?: ReactNode
  model: ReturnType<typeof useChargeActions>
}) {
  const creationKey = useCreationKey()
  const [validation, setValidation] = useState<Extract<ReturnType<typeof buildChargeSave>, { ok: false }> | null>(null)
  const [operationId, setOperationId] = useState<string | null>(null)
  const [textChanged, setTextChanged] = useState(false)
  const errorId = useId()
  const linked = charge?.transactionId != null
  const dirty = textChanged
  const savedAmount = charge ? editableEuros(charge.amountCents) : ''
  const { pending, error, change, close, getReturnFocus, draft, current } = model
  const blocked = model.unavailable || pending || draft.confirmRequired || draft.waiting
  const debits = budget.linkable.filter(({ direction }) => direction === 'debit')
  const suggestion = budget.links.find((match) => match.kind === 'charge' && match.recordId === charge?.id)
  const selected = debits.find(({ id }) => id === (operationId ?? suggestion?.transactionId))

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const result = buildChargeSave({
      data: { name: fields.get('name'), amount: fields.get('amount'), day: fields.get('day'), paid: linked || fields.has('paid') },
      charge, today: budget.today,
    })
    if (!result.ok) {
      setValidation(result)
      return
    }
    setValidation(null)
    let message = charge ? 'Charge modifiée' : 'Charge ajoutée'
    if (charge && charge.paidOn === null && result.command.fields.paidOn !== null) {
      message = 'Charge marquée comme payée'
    }
    void change({ command: result.command, message, creationKey: charge ? undefined : creationKey() })
  }

  function link() {
    if (charge && selected && !dirty) {
      void change({ command: { action: 'link-charge', id: charge.id, transactionId: selected.id }, message: 'Charge liée' })
    }
  }

  return (
    <GlassDialog open onOpenChange={(open) => { if (!open) { close() } }}>
      <GlassDialogContent tint={0.86} className="income-dialog charge-dialog" finalFocus={getReturnFocus}>
        <GlassDialogTitle>{charge ? 'Modifier la charge' : 'Ajouter une charge'}</GlassDialogTitle>
        {readNotice}
        <form method="post" className="income-form" noValidate onSubmit={submit}
          onChange={(event) => {
            if (charge) {
              setTextChanged(hasUnsavedFields({ form: new FormData(event.currentTarget),
                saved: { name: charge.name, amount: savedAmount, day: String(charge.day), paid: !linked && charge.paidOn !== null } }))
            }
          }}>
          <fieldset className="income-form-fields" disabled={pending}>
            <DialogField label="Nom de la charge">
              <input name="name" required autoComplete="off" defaultValue={charge?.name}
                aria-invalid={validation?.field === 'name' || undefined}
                aria-describedby={validation?.field === 'name' ? errorId : undefined} />
            </DialogField>
            <DialogField label="Montant en euros">
              <input name="amount" required inputMode="decimal" readOnly={linked}
                defaultValue={savedAmount}
                aria-invalid={validation?.field === 'amount' || undefined}
                aria-describedby={validation?.field === 'amount' ? errorId : undefined} />
            </DialogField>
            <DialogField label="Jour du mois">
              <input name="day" required inputMode="numeric" defaultValue={charge?.day}
                aria-invalid={validation?.field === 'day' || undefined}
                aria-describedby={validation?.field === 'day' ? errorId : undefined} />
            </DialogField>
            <label className="income-received">
              <input type="checkbox" name="paid" defaultChecked={charge?.paidOn != null} disabled={linked} /> Payée
            </label>
            {charge && dirty && <small className="dialog-field">{SAVE_BEFORE_LINK}</small>}
            {charge && linked && <div className="dialog-field">
              <small>Charge liée à une opération. Délie-la pour modifier le montant ou le paiement.</small>
              <GlassButton type="button" className="budget-action" disabled={blocked || dirty}
                onClick={() => { void change({ command: { action: 'unlink-charge', id: charge.id }, message: 'Charge déliée' }) }}>
                Délier l’opération
              </GlassButton>
            </div>}
            {charge && !linked && debits.length > 0 && <div className="dialog-field">
              <DialogField label={suggestion ? 'Opération suggérée' : 'Opération bancaire'}>
                <select value={selected?.id ?? ''} onChange={(event) => { setOperationId(event.currentTarget.value) }}>
                  <option value="">Choisir une opération</option>
                  {debits.map((operation) => <option key={operation.id} value={operation.id}>
                    {dayLabel(operation.effectiveOn)} · {operationAccount(operation)} · {euros(operation.amountCents)} · {operation.label ?? 'Débit'}
                  </option>)}
                </select>
              </DialogField>
              <GlassButton type="button" className="budget-action" disabled={blocked || dirty || !selected} onClick={link}>
                {selected && suggestion?.transactionId === selected.id ? 'Confirmer le lien' : 'Lier l’opération'}
              </GlassButton>
            </div>}
            {charge && <GlassButton type="button" className="budget-action income-delete" disabled={blocked}
              onClick={() => { void change({ command: { action: 'delete-charge', id: charge.id }, message: 'Charge supprimée' }) }}>
              Supprimer cette charge
            </GlassButton>}
          </fieldset>
          {validation && <p className="income-error" id={errorId} role="alert">{validation.message}</p>}
          {draft.confirmRequired && <BudgetDraftReview month={budget.version.month}
            details={current ? [current.name, euros(current.amountCents), `Jour ${current.day}`, current.paidOn ? 'Payée' : 'À payer', current.transactionId ? 'Opération liée' : 'Sans lien'].join(' · ') : charge ? 'Cet élément n’est plus dans la liste.' : 'Nouvelle saisie'}
            confirm={draft.confirm} />}
          {error && <p className="income-error" role="alert">{error}</p>}
          <GlassDialogFooter className="income-dialog-footer">
            <GlassButton type="button" className="budget-action" onClick={close} disabled={pending}>Fermer</GlassButton>
            <GlassButton type="submit" className="budget-primary" material="tinted" disabled={blocked}>
              {pending ? 'Enregistrement…' : charge ? 'Enregistrer la charge' : 'Ajouter la charge'}
            </GlassButton>
          </GlassDialogFooter>
        </form>
      </GlassDialogContent>
    </GlassDialog>
  )
}
