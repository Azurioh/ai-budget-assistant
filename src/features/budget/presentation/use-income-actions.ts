import { useBudgetDraft } from '@/features/budget/presentation/use-budget-draft'
import type { BudgetDisplay } from '@/features/budget/presentation/budget-display'
import type { BudgetVersion } from '@/features/budget/application/budget-version'
import { refreshStaleBudget } from '@/features/budget/presentation/stale-budget-feedback'
import { useRef, useState, type MouseEvent } from 'react'
import type { BudgetCommand, BudgetRefusal } from '@/features/budget/application/budget-command'
import type { Income } from '@/features/budget/domain/budget-records'
import { euros } from '@/features/budget/presentation/budget-display'
import { saveBudget } from '@/features/budget/presentation/server/budget.functions'

type IncomeCommand = Extract<BudgetCommand, { action: `${string}-income` }>
type Notice = { text: string; version: BudgetVersion; undo?: IncomeCommand }
type Change = { command: IncomeCommand; message: string; markedReceived?: boolean; undoAt?: BudgetVersion; creationKey?: string }
const SAVE_ERROR = 'Impossible d’enregistrer le revenu. Réessaie.'
const REFRESH_ERROR = 'Recharge la page pour actualiser le montant.'

/** @param refresh Revalidates the server route after a write.
 * @param version Current snapshot version.
 * @param write Budget server action, injectable for isolated rendering.
 * @returns Dialog selection, write status and undo controls.
 */
export function useIncomeActions({ budget, refresh, unavailable, write }: {
  budget: BudgetDisplay
  refresh: () => Promise<void>
  unavailable: boolean
  write: typeof saveBudget
}) {
  const [editing, setEditing] = useState<Income | 'new' | null>(null)
  const {version} = budget
  const current = editing && editing !== 'new' ? budget.incomes.find((record) => record.id === editing.id) ?? null : null
  const currentTarget = JSON.stringify(editing === 'new' ? 'new' : current)
  const draft = useBudgetDraft({ version, target: currentTarget })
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
    draft.open({ version, target: JSON.stringify(params.income) })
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

  async function change({ command, message, markedReceived, undoAt, creationKey }: Change) {
    const observed = undoAt ?? (editing ? draft.expected : version)
    if (unavailable || locked.current || observed === null) {
      return
    }
    locked.current = true
    setPending(true)
    setError(null)
    try {
      const result = await write({ data: { command, expected: observed, creationKey } })
      if (!result.ok) {
        setError(result.code === 'STALE_BUDGET' ? await refreshStaleBudget(refresh) : refusalMessage(result.code))
        if (!undoAt && draft.observed && editing && result.code === 'STALE_BUDGET') {
          draft.refuse(draft.observed)
        }
        if (undoAt && result.code === 'STALE_BUDGET') {
          setNotice(null)
        }
        return
      }
      const previous = result.previous
      const record = result.record
      let undoCommand: IncomeCommand | undefined
      if (!undoAt && command.action === 'report-income') {
        undoCommand = { action: 'undo-report-income', id: command.id }
      } else if (!undoAt && previous && 'source' in previous) {
        undoCommand = { action: 'restore-income', record: previous }
      } else if (!undoAt && record && 'source' in record) {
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
      setNotice({ text, version: result.version, undo: undoCommand })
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
      void change({ command: notice.undo, message: 'Modification annulée', undoAt: notice.version })
    }
  }

  return { editing, current, draft, pending, unavailable, error, notice, screen, open, close, getReturnFocus, change, undo }
}

function refusalMessage(code: BudgetRefusal) {
  switch (code) {
    case 'CREATION_KEY_REUSED':
      return 'Cette saisie a déjà été enregistrée avec d’autres valeurs. Vérifie la liste avant de recommencer.'
    case 'BUDGET_DATA_UNAVAILABLE':
      return 'Le budget est indisponible pour le moment. Réessaie.'
    case 'OPERATION_ALREADY_LINKED':
    case 'OPERATION_NOT_FOUND':
      return 'Cette opération n’est plus disponible. Recharge la page et choisis une autre opération.'
    case 'INCOME_OUTSIDE_MONTH':
      return 'Choisis une date dans le mois affiché pour ce revenu.'
    case 'LINK_LOCKED':
      return 'Délie l’opération avant de modifier le montant, le compte ou la réception du revenu.'
    case 'RECORD_NOT_FOUND':
      return 'Ce revenu n’est plus disponible. Recharge la page.'
    default:
      return 'Impossible d’enregistrer cette modification. Vérifie les informations puis réessaie.'
  }
}
