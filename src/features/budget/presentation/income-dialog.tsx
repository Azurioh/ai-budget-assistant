import { BudgetDraftReview } from '@/features/budget/presentation/budget-draft-review'
import { editableEuros } from '@/features/budget/presentation/typed-euros'
import { hasUnsavedFields, SAVE_BEFORE_LINK } from '@/features/budget/presentation/has-unsaved-fields'
import { nextMonth, shiftDay } from '@/features/budget/domain/budget-calendar'
import { useCreationKey } from '@/features/budget/presentation/use-creation-key'
import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { GlassDialog, GlassDialogContent, GlassDialogFooter, GlassDialogTitle } from '@/components/liquid-glass/glass-dialog'
import { GlassTabs } from '@/components/liquid-glass/glass-tabs'
import { DialogField } from '@/shared/ui/dialog-field'
import { buildIncomeSave } from '@/features/budget/presentation/income-form'
import { dayLabel, euros, type BudgetDisplay } from '@/features/budget/presentation/budget-display'
import type { Income } from '@/features/budget/domain/budget-records'
import type { useIncomeActions } from '@/features/budget/presentation/use-income-actions'

const CERTAINTY_OPTIONS = [
  { value: 'sure', label: 'Sûr' },
  { value: 'probable', label: 'Probable' },
  { value: 'uncertain', label: 'Incertain' },
]
const ACCOUNT_OPTIONS = [
  { value: 'professional', label: 'Pro' },
  { value: 'personal', label: 'Perso' },
]
const HINTS = new Map([
  ['sure', 'Compté dans ton reste à dépenser.'],
  ['probable', 'Tu penses le recevoir. Affiché, pas compté.'],
  ['uncertain', 'Encore trop incertain. Affiché, pas compté.'],
])


/** @param props Current snapshot, selected income and write actions.
 * @returns The add or edit dialog with its associated bank-link controls.
 */
export function IncomeDialog({ budget, income, model, readNotice }: {
  budget: BudgetDisplay
  income: Income | null
  readNotice?: ReactNode
  model: ReturnType<typeof useIncomeActions>
}) {
  const creationKey = useCreationKey()
  const month = model.draft.expected?.month ?? budget.version.month
  const [certainty, setCertainty] = useState<string>(income?.certainty ?? 'sure')
  const [accountKind, setAccountKind] = useState<string>(income?.accountKind ?? 'professional')
  const [received, setReceived] = useState(income?.receivedOn != null)
  const [validation, setValidation] = useState<{ amount: boolean; message: string } | null>(null)
  const [operationId, setOperationId] = useState('')
  const [textChanged, setTextChanged] = useState(false)
  const errorId = useId()
  const linked = income?.transactionId != null
  const dirty = textChanged || (income !== null && (certainty !== income.certainty
    || accountKind !== income.accountKind || received !== (income.receivedOn !== null)))
  const savedAmount = income ? editableEuros(income.amountCents) : ''
  const { pending, error, change, close, getReturnFocus, draft, current } = model
  const blocked = model.unavailable || pending || draft.confirmRequired || draft.waiting
  const credits = budget.linkable.filter((operation) => operation.direction === 'credit' && operation.accountKind === income?.accountKind)
  const suggestion = budget.links.find((match) => match.kind === 'income' && match.recordId === income?.id)
  const activeOperation = credits.find((operation) => operation.id === (operationId || suggestion?.transactionId))

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const result = buildIncomeSave({
      data: { source: fields.get('source'), amount: fields.get('amount'), expectedOn: fields.get('expectedOn'), certainty, accountKind, received },
      income, today: budget.today,
    })
    if (!result.ok) {
      setValidation(result)
      return
    }
    setValidation(null)
    const message = result.markedReceived ? 'Revenu marqué comme reçu' : income ? 'Revenu modifié' : 'Revenu ajouté'
    void change({ command: result.command, message, markedReceived: result.markedReceived, creationKey: income ? undefined : creationKey() })
  }

  function link() {
    if (income && activeOperation && !dirty) {
      void change({
        command: { action: 'link-income', id: income.id, transactionId: activeOperation.id },
        message: 'Revenu lié', markedReceived: income.receivedOn === null,
      })
    }
  }

  return (
    <GlassDialog open onOpenChange={(open) => { if (!open) { close() } }}>
      <GlassDialogContent tint={0.86} className="income-dialog" finalFocus={getReturnFocus}>
        <GlassDialogTitle>{income ? 'Modifier le revenu' : 'Ajouter un revenu'}</GlassDialogTitle>
        {readNotice}
        <form method="post" className="income-form" noValidate onSubmit={submit}
          onChange={(event) => {
            if (income) {
              setTextChanged(hasUnsavedFields({ form: new FormData(event.currentTarget),
                saved: { source: income.source, amount: savedAmount, expectedOn: income.expectedOn } }))
            }
          }}>
          <fieldset className="income-form-fields" disabled={pending}>
            <DialogField label="Client ou source">
              <input name="source" required autoComplete="off" defaultValue={income?.source} />
            </DialogField>
            <DialogField label="Montant en euros">
              <input name="amount" required inputMode="decimal" readOnly={linked}
                defaultValue={savedAmount}
                aria-invalid={validation?.amount || undefined} aria-describedby={validation?.amount ? errorId : undefined} />
              {validation?.amount && <small className="income-error" id={errorId} role="alert">{validation.message}</small>}
            </DialogField>
            <div className="dialog-field">
              <span>Certitude</span>
              <GlassTabs aria-label="Certitude" size="lg" options={CERTAINTY_OPTIONS} value={received ? 'sure' : certainty}
                onValueChange={(value) => { if (!received) { setCertainty(value) } }} />
              <small>{HINTS.get(received ? 'sure' : certainty)}</small>
            </div>
            <div className="dialog-field">
              <span>Compte qui reçoit l’argent</span>
              <GlassTabs aria-label="Compte" size="lg" options={ACCOUNT_OPTIONS} value={accountKind}
                onValueChange={(value) => { if (!linked) { setAccountKind(value) } }} />
              <small>{accountKind === 'professional' ? 'Les cotisations sont mises de côté.' : 'Pas de cotisations sur ce revenu.'}</small>
            </div>
            <DialogField label="Date attendue">
              <input type="date" name="expectedOn" min={month} max={shiftDay({ date: nextMonth(month), days: -1 })} required defaultValue={income?.expectedOn ?? budget.today} />
            </DialogField>
            <label className="income-received">
              <input type="checkbox" checked={received} disabled={linked || pending}
                onChange={(event) => { setReceived(event.target.checked) }} /> Reçu
            </label>
            {income && dirty && <small className="dialog-field">{SAVE_BEFORE_LINK}</small>}
            {income && linked && <div className="dialog-field">
              <small>Revenu lié à une opération. Délie-la pour modifier le montant ou le compte.</small>
              <GlassButton type="button" className="budget-action" disabled={blocked || dirty}
                onClick={() => { void change({ command: { action: 'unlink-income', id: income.id }, message: 'Revenu délié' }) }}>
                Délier l’opération
              </GlassButton>
            </div>}
            {income && !linked && credits.length > 0 && <div className="dialog-field">
              <DialogField label={suggestion ? 'Opération suggérée' : 'Opération bancaire'}>
                <select value={activeOperation?.id ?? ''} disabled={pending}
                  onChange={(event) => { setOperationId(event.target.value) }}>
                  {!activeOperation && <option value="">Choisir une opération</option>}
                  {credits.map((operation) => <option key={operation.id} value={operation.id}>
                    {dayLabel(operation.effectiveOn)} · {euros(operation.amountCents)} · {operation.label ?? 'Crédit'}
                  </option>)}
                </select>
              </DialogField>
              <GlassButton type="button" className="budget-action" disabled={blocked || dirty || !activeOperation} onClick={link}>
                {suggestion?.transactionId === activeOperation?.id && activeOperation ? 'Confirmer le lien' : 'Lier l’opération'}
              </GlassButton>
            </div>}
            {income && <GlassButton type="button" className="budget-action income-delete" disabled={blocked}
              onClick={() => { void change({ command: { action: 'delete-income', id: income.id }, message: 'Revenu supprimé' }) }}>
              Supprimer ce revenu
            </GlassButton>}
          </fieldset>
          {validation && !validation.amount && <p className="income-error" role="alert">{validation.message}</p>}
          {draft.confirmRequired && <BudgetDraftReview month={budget.version.month}
            details={current ? [current.source, euros(current.amountCents), dayLabel(current.expectedOn), current.accountKind === 'professional' ? 'Compte pro' : 'Compte perso', current.receivedOn ? `Reçu le ${dayLabel(current.receivedOn)}` : 'À recevoir', CERTAINTY_OPTIONS.find(({ value }) => value === current.certainty)?.label, current.transactionId ? 'Opération liée' : 'Sans lien'].join(' · ') : income ? 'Cet élément n’est plus dans la liste.' : 'Nouvelle saisie'}
            confirm={draft.confirm} />}
          {error && <p className="income-error" role="alert">{error}</p>}
          <GlassDialogFooter className="income-dialog-footer">
            <GlassButton type="button" className="budget-action" onClick={close} disabled={pending}>Fermer</GlassButton>
            <GlassButton type="submit" className="budget-primary" material="tinted" disabled={blocked}>
              {pending ? 'Enregistrement…' : income ? 'Enregistrer' : 'Ajouter'}
            </GlassButton>
          </GlassDialogFooter>
        </form>
      </GlassDialogContent>
    </GlassDialog>
  )
}
