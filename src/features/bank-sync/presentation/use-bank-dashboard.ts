import { useEffect, useState } from 'react'
import type { AccountKind } from '@/shared/domain/account-kind'
import {
  connectBankAccount, getBankDashboard, saveBankAccountKind, syncConnectedAccount,
} from '@/features/bank-sync/presentation/server/bank-sync.functions'
import { bankErrorMessage } from '@/features/bank-sync/presentation/bank-dashboard-messages'

const REFRESH_INTERVAL_MS = 3_000
const CONNECT_ERROR = 'Impossible de demander l’autorisation bancaire. Réessayez.'
const SYNC_ERROR = 'Impossible de synchroniser ce compte. Réessayez.'
const SAVE_ERROR = 'Impossible d’enregistrer le type de compte. Réessayez.'
const REFRESH_ERROR = 'Impossible d’actualiser la page. Réessayez.'

type DashboardResult = Awaited<ReturnType<typeof getBankDashboard>>
type Action = { type: 'connect' | 'refresh' } | { type: 'sync' | 'correct'; accountId: string }
type Notice = { accountId?: string; text: string }

/** @param params The protected loader result and its invalidation function.
 * @returns Dashboard state, polling and owner actions.
 */
export function useBankDashboard({ result, refresh }: { result: DashboardResult; refresh: (options: { sync: true }) => Promise<void> }) {
  const [action, setAction] = useState<Action | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const isSyncing = (result.ok && result.syncing) || action?.type === 'sync'

  useEffect(() => {
    if (!isSyncing) {
      return
    }
    let timer: ReturnType<typeof setTimeout>
    let active = true
    const poll = async () => {
      try {
        await refresh({ sync: true })
      } catch {
        // The next poll can recover from a temporary transport failure.
      } finally {
        if (active) {
          timer = setTimeout(poll, REFRESH_INTERVAL_MS)
        }
      }
    }
    timer = setTimeout(poll, REFRESH_INTERVAL_MS)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [isSyncing, refresh])

  async function connect(kind: AccountKind) {
    setAction({ type: 'connect' })
    setNotice(null)
    try {
      const connected = await connectBankAccount({ data: { kind } })
      if (!connected.ok) {
        setNotice({ text: bankErrorMessage({ code: connected.code, fallback: CONNECT_ERROR }) })
      } else if (connected.next === 'redirect') {
        window.location.assign(connected.url)
        return
      } else {
        const choices = connected.names.length ? ` Banques correspondantes possibles : ${connected.names.join(', ')}.` : ''
        setNotice({ text: `La banque configurée est introuvable. Vérifiez son nom dans les réglages locaux.${choices}` })
      }
    } catch {
      setNotice({ text: CONNECT_ERROR })
    }
    setAction(null)
  }

  async function sync(accountId: string) {
    setAction({ type: 'sync', accountId })
    setNotice(null)
    let succeeded = false
    try {
      const synced = await syncConnectedAccount({ data: { accountId } })
      succeeded = synced.ok
      if (!synced.ok) {
        setNotice({ accountId, text: bankErrorMessage({ code: synced.code, fallback: SYNC_ERROR }) })
      }
      await refresh({ sync: true })
    } catch {
      setNotice({ accountId, text: SYNC_ERROR })
    } finally {
      setAction(null)
    }
    return succeeded
  }

  async function correct(params: { accountId: string; kind: AccountKind }) {
    setAction({ type: 'correct', accountId: params.accountId })
    setNotice(null)
    try {
      const saved = await saveBankAccountKind({ data: params })
      if (saved.ok) {
        await refresh({ sync: true })
        setNotice({ accountId: params.accountId, text: 'Type de compte enregistré.' })
      } else {
        setNotice({ accountId: params.accountId, text: bankErrorMessage({ code: saved.code, fallback: SAVE_ERROR }) })
      }
    } catch {
      setNotice({ accountId: params.accountId, text: SAVE_ERROR })
    } finally {
      setAction(null)
    }
  }

  async function retryRead() {
    setAction({ type: 'refresh' })
    setNotice(null)
    try {
      await refresh({ sync: true })
    } catch {
      setNotice({ text: REFRESH_ERROR })
    } finally {
      setAction(null)
    }
  }

  return { result, action, notice, isSyncing, connect, sync, correct, retryRead }
}
