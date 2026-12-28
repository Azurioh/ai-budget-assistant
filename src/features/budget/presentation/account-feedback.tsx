import { GlassButton } from '@/components/liquid-glass/glass-button'
import { GlassCard } from '@/components/liquid-glass/glass-card'
import type { useAccountActions } from '@/features/budget/presentation/use-account-actions'

/** @param model Current save state and its undo action.
 * @returns Comptes save feedback while working outside a dialog.
 */
export function AccountFeedback(model: ReturnType<typeof useAccountActions>) {
  const { notice, pending, editing, error, undo } = model
  return (
    <div className="accounts-feedback" ref={model.screen} tabIndex={-1} aria-label="Modifications des comptes">
      {(notice || (!editing && (error || pending))) && <GlassCard className="budget-feedback" live={false}>
        {notice && <div className="budget-feedback-row">
          <p role="status">{notice.text}</p>
          {notice.undo && <GlassButton type="button" className="budget-action" disabled={pending || model.unavailable} onClick={undo}>Annuler</GlassButton>}
        </div>}
        {!editing && pending && <p role="status">Enregistrement…</p>}
        {!editing && error && <p className="income-error" role="alert">{error}</p>}
      </GlassCard>}
    </div>
  )
}
