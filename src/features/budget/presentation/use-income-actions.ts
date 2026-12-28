import { useRef, useState, type MouseEvent } from 'react'
import type { BudgetCommand, BudgetRefusal } from '@/features/budget/application/budget-command'
import type { Income } from '@/features/budget/domain/budget-records'
import { euros } from '@/features/budget/presentation/budget-display'
import { saveBudget } from '@/features/budget/presentation/server/budget.functions'

type IncomeCommand = Extract<BudgetCommand, { action: `${string}-income` }>
type Notice = { text: string; undo?: IncomeCommand }
type Change = { command: IncomeCommand; message: string; markedReceived?: boolean; undoing?: boolean }
const SAVE_ERROR = 'Impossible d’enregistrer le revenu. Réessaie.'
const REFRESH_ERROR = 'Recharge la page pour actualiser le montant.'

/** @param refresh Revalidates the server route after a write.
 * @param write Budget server action, injectable for isolated rendering.
 * @returns Dialog selection, write status and undo controls.
 */
export function useIncomeActions({ refresh, write }: {
  refresh: () => Promise<void>
  write: typeof saveBudget
}) {
  const [editing, setEditing] = useState<Income | 'new' | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const locked = useRef(false)
  const opener = useRef<HTMLElement | null>(null)
  const screen = useRef<HTMLElement | null>(null)

  function open(params: { event: MouseEvent<HTMLElement>; income: Income | 'new' }) {
    if (locked.current) {
      return
    }
    opener.current = params.event.currentTarget
    setError(null)
    setEditing(params.income)
  }

  function close() {
    if (!locked.current) {
      dismissDialog()
      setError(null)
    }
  }

  function getReturnFocus() {
    return opener.current?.isConnected ? opener.current : screen.current
  }

  function dismissDialog() {
    setEditing(null)
    if (editing) {
      requestAnimationFrame(() => { getReturnFocus()?.focus({ preventScroll: true }) })
    }
  }

  async function change({ command, message, markedReceived, undoing }: Change) {
    if (locked.current) {
      return
    }
    locked.current = true
    setPending(true)
    setError(null)
    try {
      const result = await write({ data: command })
      if (!result.ok) {
        setError(refusalMessage(result.code))
        return
      }
      const previous = result.previous
      const record = result.record
      let undoCommand: IncomeCommand | undefined
      if (!undoing && previous && 'source' in previous) {
        undoCommand = { action: 'restore-income', record: previous }
      } else if (!undoing && record && 'source' in record) {
        undoCommand = { action: 'delete-income', id: record.id }
      }
      const setAside = result.contributionDeltaCents ?? 0
      const confirmation = markedReceived || setAside > 0
        ? `${message}. ${euros(Math.max(setAside, 0))} mis de côté pour les cotisations.`
        : message
      let text = confirmation
      try {
        await refresh()
      } catch {
        text = `${confirmation} ${REFRESH_ERROR}`
      }
      setNotice({ text, undo: undoCommand })
      dismissDialog()
    } catch {
      setError(SAVE_ERROR)
    } finally {
      locked.current = false
      setPending(false)
    }
  }

  function undo() {
    if (notice?.undo) {
      void change({ command: notice.undo, message: 'Modification annulée', undoing: true })
    }
  }

  return { editing, pending, error, notice, screen, open, close, getReturnFocus, change, undo }
}

function refusalMessage(code: BudgetRefusal) {
  switch (code) {
    case 'BUDGET_DATA_UNAVAILABLE':
      return 'Le budget est indisponible pour le moment. Réessaie.'
    case 'OPERATION_ALREADY_LINKED':
    case 'OPERATION_NOT_FOUND':
      return 'Cette opération n’est plus disponible. Recharge la page et choisis une autre opération.'
    case 'LINK_LOCKED':
      return 'Délie l’opération avant de modifier le montant, le compte ou la réception du revenu.'
    case 'RECORD_NOT_FOUND':
      return 'Ce revenu n’est plus disponible. Recharge la page.'
    default:
      return 'Impossible d’enregistrer cette modification. Vérifie les informations puis réessaie.'
  }
}
