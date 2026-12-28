import { useRef, useState, type MouseEvent } from 'react'
import type { BudgetCommand, BudgetRefusal, BudgetWriteResult } from '@/features/budget/application/budget-command'
import type { BudgetMonth, FixedCharge } from '@/features/budget/domain/budget-records'
import type { saveBudget } from '@/features/budget/presentation/server/budget.functions'

type ChargeCommand = Extract<BudgetCommand, { action: `${string}-charge` | 'save-settings' }>
type Change = { command: ChargeCommand; message: string; undoing?: boolean }
type Notice = { text: string; undo: ChargeCommand | null }
type Settings = Pick<BudgetMonth, 'activity' | 'incomeTaxIncluded' | 'plannedSavingsCents'>

const SAVE_ERROR = 'Impossible d’enregistrer cette modification. Réessaie.'

/** @param params The current settings, server write and refresh actions.
 * @returns Charge dialog, changes to charges and settings, and undo.
 */
export function useChargeActions({ settings, refresh, write }: {
  settings: BudgetMonth
  refresh: () => Promise<void>
  write: typeof saveBudget
}) {
  const [editing, setEditing] = useState<FixedCharge | 'new' | null>(null)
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

  async function change({ command, message, undoing }: Change) {
    if (locked.current) {
      return false
    }
    locked.current = true
    setPending(true)
    setError(null)
    try {
      const result = await write({ data: command })
      if (!result.ok) {
        setError(refusalMessage(result.code))
        return false
      }
      let text = message
      try {
        await refresh()
      } catch {
        text = `${message}. Recharge la page pour actualiser les montants.`
      }
      setNotice({ text, undo: undoing ? null : undoFor(result) })
      setEditing(null)
      if (editing) {
        requestAnimationFrame(() => { getReturnFocus()?.focus({ preventScroll: true }) })
      }
      return true
    } catch {
      setError(SAVE_ERROR)
      return false
    } finally {
      locked.current = false
      setPending(false)
    }
  }

  function saveSettings({ values, message }: { values: Partial<Settings>; message: string }) {
    const command = settingsCommand(settings)
    return change({ command: { ...command, ...values }, message })
  }

  function undo() {
    if (notice?.undo) {
      void change({ command: notice.undo, message: 'Modification annulée', undoing: true })
    }
  }

  return { editing, pending, error, notice, screen, open, close, getReturnFocus, change, saveSettings, undo }
}

function settingsCommand({ activity, incomeTaxIncluded, plannedSavingsCents }: BudgetMonth): Extract<BudgetCommand, { action: 'save-settings' }> {
  return { action: 'save-settings', activity, incomeTaxIncluded, plannedSavingsCents }
}

function undoFor({ previous, record }: Extract<BudgetWriteResult, { ok: true }>): ChargeCommand | null {
  if (previous && 'day' in previous) {
    return { action: 'restore-charge', record: previous }
  }
  if (previous && 'activity' in previous) {
    return settingsCommand(previous)
  }
  if (record && 'day' in record) {
    return { action: 'delete-charge', id: record.id }
  }
  return null
}

function refusalMessage(code: BudgetRefusal) {
  switch (code) {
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
