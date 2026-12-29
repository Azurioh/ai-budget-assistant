import { useBudgetDraft } from '@/features/budget/presentation/use-budget-draft'
import { prepareBalanceReference } from '@/features/budget/application/prepare-balance-reference'
import type { BudgetVersion } from '@/features/budget/application/budget-version'
import { refreshStaleBudget } from '@/features/budget/presentation/stale-budget-feedback'
import { useRef, useState, type MouseEvent } from 'react'
import type { BudgetCommand, BudgetRefusal } from '@/features/budget/application/budget-command'
import type { SavingsAccount } from '@/features/budget/domain/budget-records'
import { accountUndo } from '@/features/budget/presentation/account-undo'
import type { BudgetDisplay } from '@/features/budget/presentation/budget-display'
import type { saveBudget } from '@/features/budget/presentation/server/budget.functions'

type CurrentAccount = BudgetDisplay['currentAccounts'][number]
type BalanceTarget = { type: 'balance'; account: CurrentAccount; reference: Date | null; syncFailed: boolean }
type EditTarget = BalanceTarget | { type: 'savings'; account: SavingsAccount | null } | { type: 'operation'; id: string }
type Change = { command: BudgetCommand; message: string; undoAt?: BudgetVersion; creationKey?: string }
type Notice = { text: string; version: BudgetVersion; undo: BudgetCommand | null }

const SAVE_ERROR = 'Impossible d’enregistrer cette modification. Réessaie.'

/** @param params Protected write, refresh and balance sync actions.
 * @returns Comptes state, mutations, dialog focus and undo.
 */
export function useAccountActions({ budget, refresh, unavailable, write, readBalance, sync }: {
  budget: BudgetDisplay | null
  refresh: () => Promise<void>
  unavailable: boolean
  write: typeof saveBudget
  readBalance: (accountId: string) => Promise<(CurrentAccount & { version: BudgetVersion }) | null>
  sync: (accountId: string) => Promise<boolean>
}) {
  const [editing, setEditing] = useState<EditTarget | null>(null)
  const version = budget?.version ?? null
  const latestTarget = currentTarget({ budget, editing })
  const draft = useBudgetDraft(version && { version, target: JSON.stringify(latestTarget) })
  const [pending, setPending] = useState(false)
  const [syncing, setSyncing] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const lock = useRef(false)
  const opener = useRef<HTMLElement | null>(null)
  const savedFocus = useRef<(() => HTMLElement | null) | undefined>(undefined)
  const screen = useRef<HTMLDivElement | null>(null)

  function prepare(event: MouseEvent<HTMLElement>) {
    if (lock.current) {
      return false
    }
    opener.current = event.currentTarget
    savedFocus.current = undefined
    setError(null)
    return true
  }

  function open({ event, target, focusAfterSave }: {
    event: MouseEvent<HTMLElement>
    target: Exclude<EditTarget, BalanceTarget>
    focusAfterSave?: () => HTMLElement | null
  }) {
    if (version && prepare(event)) {
      savedFocus.current = focusAfterSave
      draft.open({ version, target: JSON.stringify(currentTarget({ budget, editing: target })) })
      setEditing(target)
    }
  }

  async function openBalance({ event, account }: { event: MouseEvent<HTMLElement>; account: CurrentAccount }) {
    if (unavailable || !prepare(event)) {
      return
    }
    lock.current = true
    setSyncing(account.id)
    try {
      const prepared = await prepareBalanceReference({ read: () => readBalance(account.id), sync: () => sync(account.id) })
      if (prepared) {
        const { state: { version: readVersion, ...readAccount }, reference, syncFailed } = prepared
        draft.open({ version: readVersion, target: JSON.stringify(balanceTarget(readAccount)) })
        setEditing({ type: 'balance', account: readAccount, reference, syncFailed })
      } else {
        setError('Impossible de vérifier la dernière synchronisation. Réessaie d’ouvrir la saisie du solde.')
      }
    } catch {
      setError('Impossible de vérifier la dernière synchronisation. Réessaie d’ouvrir la saisie du solde.')
    } finally {
      lock.current = false
      setSyncing(null)
    }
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

  async function change({ command, message, undoAt, creationKey }: Change) {
    const observed = undoAt ?? (editing ? draft.expected : version)
    if (unavailable || lock.current || observed === null) {
      return false
    }
    lock.current = true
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
        return false
      }
      let text = message
      try {
        await refresh()
      } catch {
        text = `${message}. Recharge la page pour actualiser les montants.`
      }
      setNotice({ text, version: result.version, undo: undoAt ? null : accountUndo({ result, command }) })
      if (editing) {
        opener.current = savedFocus.current?.() ?? opener.current
        dismiss()
      }
      return true
    } catch {
      setError(SAVE_ERROR)
      return false
    } finally {
      lock.current = false
      setPending(false)
    }
  }

  function undo() {
    if (notice?.undo) {
      return change({ command: notice.undo, message: 'Modification annulée', undoAt: notice.version })
    }
    return false
  }

  return { editing, target: latestTarget, draft, pending, unavailable, syncing, error, notice, screen, open, openBalance, getReturnFocus, close, change, undo }
}

function refusalMessage(code: BudgetRefusal) {
  switch (code) {
    case 'CREATION_KEY_REUSED':
      return 'Cette saisie a déjà été enregistrée avec d’autres valeurs. Vérifie la liste avant de recommencer.'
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


function balanceTarget(account: CurrentAccount) {
  return { kind: account.kind, saved: account.saved }
}

function currentTarget({ budget, editing }: { budget: BudgetDisplay | null; editing: EditTarget | null }) {
  if (editing?.type === 'balance') {
    const account = budget?.currentAccounts.find(({ id }) => id === editing.account.id)
    return account ? balanceTarget(account) : null
  }
  if (editing?.type === 'savings') {
    return editing.account ? budget?.savings.find(({ id }) => id === editing.account?.id) ?? null : 'new' as const
  }
  if (editing?.type === 'operation') {
    return budget?.operations.find(({ id }) => id === editing.id) ?? null
  }
  return null
}
