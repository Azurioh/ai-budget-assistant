import { useRef, useState, type MouseEvent } from 'react'
import type { BudgetCommand, BudgetRefusal } from '@/features/budget/application/budget-command'
import type { SavingsAccount } from '@/features/budget/domain/budget-records'
import { accountUndo } from '@/features/budget/presentation/account-undo'
import type { BudgetDisplay } from '@/features/budget/presentation/budget-display'
import type { saveBudget } from '@/features/budget/presentation/server/budget.functions'

type CurrentAccount = BudgetDisplay['currentAccounts'][number]
type BalanceTarget = { type: 'balance'; account: CurrentAccount; reference: Date | null; syncFailed: boolean }
type EditTarget = BalanceTarget | { type: 'savings'; account: SavingsAccount | null } | { type: 'operation'; id: string }
type Change = { command: BudgetCommand; message: string; undoing?: boolean }
type Notice = { text: string; undo: BudgetCommand | null }

const SAVE_ERROR = 'Impossible d’enregistrer cette modification. Réessaie.'

/** @param params Protected write, refresh and balance sync actions.
 * @returns Comptes state, mutations, dialog focus and undo.
 */
export function useAccountActions({ refresh, write, sync }: {
  refresh: () => Promise<void>
  write: typeof saveBudget
  sync: (accountId: string) => Promise<Date | null>
}) {
  const [editing, setEditing] = useState<EditTarget | null>(null)
  const [pending, setPending] = useState(false)
  const [syncing, setSyncing] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const lock = useRef(false)
  const opener = useRef<HTMLElement | null>(null)
  const screen = useRef<HTMLDivElement | null>(null)

  function prepare(event: MouseEvent<HTMLElement>) {
    if (lock.current) {
      return false
    }
    opener.current = event.currentTarget
    setError(null)
    return true
  }

  function open({ event, target }: { event: MouseEvent<HTMLElement>; target: Exclude<EditTarget, BalanceTarget> }) {
    if (prepare(event)) {
      setEditing(target)
    }
  }

  async function openBalance({ event, account }: { event: MouseEvent<HTMLElement>; account: CurrentAccount }) {
    if (!prepare(event)) {
      return
    }
    let reference = account.lastBookedSyncAt
    let syncFailed = false
    if (account.needsBalanceSync) {
      lock.current = true
      setSyncing(account.id)
      try {
        const synced = await sync(account.id)
        syncFailed = synced === null
        reference = synced ?? reference
      } catch {
        syncFailed = true
      } finally {
        lock.current = false
        setSyncing(null)
      }
    }
    setEditing({ type: 'balance', account, reference, syncFailed })
  }

  function getReturnFocus() {
    return opener.current?.isConnected ? opener.current : screen.current
  }

  function dismiss() {
    setEditing(null)
    setError(null)
    requestAnimationFrame(() => { getReturnFocus()?.focus({ preventScroll: true }) })
  }

  function close() {
    if (!lock.current) {
      dismiss()
    }
  }

  async function change({ command, message, undoing }: Change) {
    if (lock.current) {
      return
    }
    lock.current = true
    setPending(true)
    setError(null)
    try {
      const result = await write({ data: command })
      if (!result.ok) {
        setError(refusalMessage(result.code))
        return
      }
      let text = message
      try {
        await refresh()
      } catch {
        text = `${message}. Recharge la page pour actualiser les montants.`
      }
      setNotice({ text, undo: undoing ? null : accountUndo({ result, command }) })
      if (editing) {
        dismiss()
      }
    } catch {
      setError(SAVE_ERROR)
    } finally {
      lock.current = false
      setPending(false)
    }
  }

  function undo() {
    if (notice?.undo) {
      void change({ command: notice.undo, message: 'Modification annulée', undoing: true })
    }
  }

  return { editing, pending, syncing, error, notice, screen, open, openBalance, getReturnFocus, close, change, undo }
}

function refusalMessage(code: BudgetRefusal) {
  switch (code) {
    case 'OPERATION_PENDING':
      return 'Attends que la banque comptabilise cette opération avant de la modifier.'
    case 'OPERATION_LINKED':
    case 'OPERATION_ALREADY_LINKED':
      return 'Retire le lien avec le revenu ou la charge pour modifier cette opération.'
    case 'SYNC_REFERENCE_INVALID':
      return 'La synchronisation de référence est indisponible. Ferme puis rouvre la saisie du solde.'
    case 'OPERATION_NOT_FOUND':
    case 'SAVINGS_ACCOUNT_NOT_FOUND':
    case 'ACCOUNT_NOT_FOUND':
    case 'RECORD_NOT_FOUND':
      return 'Cet élément n’est plus disponible. Recharge la page pour actualiser la liste.'
    default:
      return SAVE_ERROR
  }
}
