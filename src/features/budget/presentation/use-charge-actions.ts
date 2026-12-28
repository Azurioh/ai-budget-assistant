import { useBudgetDraft } from '@/features/budget/presentation/use-budget-draft'
import type { BudgetDisplay } from '@/features/budget/presentation/budget-display'
import type { BudgetVersion } from '@/features/budget/application/budget-version'
import { refreshStaleBudget } from '@/features/budget/presentation/stale-budget-feedback'
import { useRef, useState, type MouseEvent } from 'react'
import type { BudgetCommand, BudgetRefusal, BudgetWriteResult } from '@/features/budget/application/budget-command'
import type { BudgetMonth, FixedCharge } from '@/features/budget/domain/budget-records'
import type { saveBudget } from '@/features/budget/presentation/server/budget.functions'

type ChargeCommand = Extract<BudgetCommand, { action: `${string}-charge` | 'save-settings' }>
type WriteFeedback = { onStale?: () => void; onError?: (message: string | null) => void }
type Change = WriteFeedback & { command: ChargeCommand; message: string; undoAt?: BudgetVersion; creationKey?: string; expected?: BudgetVersion }
type Notice = { text: string; version: BudgetVersion; undo: ChargeCommand | null }
type Settings = Pick<BudgetMonth, 'activity' | 'incomeTaxIncluded' | 'plannedSavingsCents'>

const SAVE_ERROR = 'Impossible d’enregistrer cette modification. Réessaie.'

/** @param params The current settings, server write and refresh actions.
 * @returns Charge dialog, changes to charges and settings, and undo.
 */
export function useChargeActions({ budget, refresh, unavailable, write }: {
  budget: BudgetDisplay
  refresh: () => Promise<void>
  unavailable: boolean
  write: typeof saveBudget
}) {
  const [editing, setEditing] = useState<FixedCharge | 'new' | null>(null)
  const {version} = budget
  const current = editing && editing !== 'new' ? budget.charges.find((record) => record.id === editing.id) ?? null : null
  const currentTarget = JSON.stringify(editing === 'new' ? 'new' : current)
  const draft = useBudgetDraft({ version, target: currentTarget })
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const locked = useRef(false)
  const opener = useRef<HTMLElement | null>(null)
  const screen = useRef<HTMLElement | null>(null)

  function open({ event, charge }: { event: MouseEvent<HTMLElement>; charge: FixedCharge | 'new' }) {
    if (locked.current) {
      return
    }
    draft.open({ version, target: JSON.stringify(charge) })
    opener.current = event.currentTarget
    setError(null)
    setEditing(charge)
  }

  function getReturnFocus() {
    return opener.current?.isConnected ? opener.current : screen.current
  }

  function close() {
    if (locked.current) {
      return
    }
    setEditing(null)
    setError(null)
    requestAnimationFrame(() => { getReturnFocus()?.focus({ preventScroll: true }) })
  }

  async function change({ command, message, undoAt, creationKey, expected, onStale, onError }: Change) {
    const observed = undoAt ?? expected ?? (editing ? draft.expected : version)
    if (unavailable || locked.current || observed === null) {
      return false
    }
    locked.current = true
    setPending(true)
    const reportError = onError ?? setError
    reportError(null)
    try {
      const result = await write({ data: { command, expected: observed, creationKey } })
      if (!result.ok) {
        if (result.code === 'STALE_BUDGET') {
          onStale?.()
        }
        reportError(result.code === 'STALE_BUDGET' ? await refreshStaleBudget(refresh) : refusalMessage(result.code))
        if (!undoAt && draft.observed && editing && result.code === 'STALE_BUDGET') {
          draft.refuse(draft.observed)
        }
        if (undoAt && result.code === 'STALE_BUDGET') {
          setNotice(null)
        }
        return false
      }
      let text = message
      try {
        await refresh()
      } catch {
        text = `${message}. Recharge la page pour actualiser les montants.`
      }
      setNotice({ text, version: result.version, undo: undoAt ? null : undoFor({ result, command }) })
      setEditing(null)
      if (editing) {
        requestAnimationFrame(() => { getReturnFocus()?.focus({ preventScroll: true }) })
      }
      return true
    } catch {
      reportError(SAVE_ERROR)
      return false
    } finally {
      locked.current = false
      setPending(false)
    }
  }

  function saveSettings({ values, message, expected, onStale, onError }: WriteFeedback & { values: Partial<Settings>; message: string; expected: BudgetVersion }) {
    return change({ command: { action: 'save-settings', ...values }, message, expected, onStale, onError })
  }

  function undo() {
    if (notice?.undo) {
      void change({ command: notice.undo, message: 'Modification annulée', undoAt: notice.version })
    }
  }

  return { editing, current, draft, pending, unavailable, error, notice, screen, open, close, getReturnFocus, change, saveSettings, undo }
}

function undoFor({ result: { previous, record }, command }: {
  result: Extract<BudgetWriteResult, { ok: true }>
  command: ChargeCommand
}): ChargeCommand | null {
  if (previous && 'day' in previous) {
    return { action: 'restore-charge', record: previous }
  }
  if (command.action === 'save-settings' && previous && 'activity' in previous) {
    return {
      action: 'save-settings',
      ...(command.activity === undefined ? {} : { activity: previous.activity }),
      ...(command.incomeTaxIncluded === undefined ? {} : { incomeTaxIncluded: previous.incomeTaxIncluded }),
      ...(command.plannedSavingsCents === undefined ? {} : { plannedSavingsCents: previous.plannedSavingsCents }),
    }
  }
  if (record && 'day' in record) {
    return { action: 'delete-charge', id: record.id }
  }
  return null
}

function refusalMessage(code: BudgetRefusal) {
  switch (code) {
    case 'CREATION_KEY_REUSED':
      return 'Cette saisie a déjà été enregistrée avec d’autres valeurs. Vérifie la liste avant de recommencer.'
    case 'BUDGET_DATA_UNAVAILABLE':
      return 'Le budget est indisponible pour le moment. Réessaie.'
    case 'OPERATION_ALREADY_LINKED':
    case 'OPERATION_NOT_FOUND':
    case 'OPERATION_OUTSIDE_WINDOW':
      return 'Cette opération n’est plus disponible. Recharge la page et choisis une autre opération.'
    case 'LINK_LOCKED':
      return 'Délie l’opération avant de modifier le montant ou le paiement.'
    case 'RECORD_NOT_FOUND':
      return 'Cette charge n’est plus disponible. Recharge la page.'
    default:
      return SAVE_ERROR
  }
}
