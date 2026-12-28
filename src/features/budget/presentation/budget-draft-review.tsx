import { GlassButton } from '@/components/liquid-glass/glass-button'
import { monthLabel } from '@/features/budget/presentation/budget-display'

/** @param props The refreshed month and target that require review.
 * @returns Explicit confirmation to use the refreshed version while keeping the draft.
 */
export function BudgetDraftReview({ month, details, confirm }: { month: string; details: string; confirm: () => void }) {
  return <div className="dialog-field">
    <p role="status">Informations actuelles · {monthLabel(month)} · {details}</p>
    <GlassButton type="button" className="budget-action" onClick={confirm}>Confirmer et garder ma saisie</GlassButton>
  </div>
}
