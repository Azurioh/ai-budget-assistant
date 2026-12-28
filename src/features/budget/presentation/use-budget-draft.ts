import { useState } from 'react'
import type { BudgetVersion } from '@/features/budget/application/budget-version'

type Snapshot = { version: BudgetVersion; target: string }
type Draft = Snapshot & { refused: boolean }

/** @param current Latest route snapshot for the form target.
 * @returns Version reconciliation for a mounted form after a stale refusal.
 */
export function useBudgetDraft(current: Snapshot | null) {
  const [draft, setDraft] = useState<Draft | null>(null)
  const newer = Boolean(current && draft && (current.version.month > draft.version.month
    || current.version.revision > draft.version.revision))
  const confirmRequired = Boolean(newer && current && draft && draft.refused
    && (draft.version.month !== current.version.month || draft.target !== current.target))
  const observed = draft?.refused
    ? newer && !confirmRequired ? current : null
    : draft
  const expected = observed?.version ?? null

  function open(snapshot: Snapshot) {
    setDraft({ ...snapshot, refused: false })
  }

  function refuse(snapshot: Snapshot) {
    setDraft({ ...snapshot, refused: true })
  }

  function clear() {
    setDraft(null)
  }

  function confirm() {
    if (confirmRequired && current) {
      open(current)
    }
  }

  const refusedMonth = draft?.refused ? draft.version.month : null
  return { expected, observed, open, clear, refuse, confirm, confirmRequired, refusedMonth, waiting: refusedMonth !== null && !newer }
}
