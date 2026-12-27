import { bankSyncErrorCode } from '@/features/bank-sync/application/bank-sync-error-code'
import type { BankClient } from '@/features/bank-sync/application/ports/bank-client'
import type { SyncCounts, SyncErrorCode, SyncRepository, SyncRun } from '@/features/bank-sync/application/ports/sync.repository'
import type { DateProvider } from '@/shared/providers/date.provider'
import { dateFromEpoch, dateFromIso } from '@/shared/providers/real-date.provider'

const DAY_MS = 24 * 60 * 60 * 1000
/** Maximum age of a running sync before another attempt can interrupt it. */
export const STALE_SYNC_RUN_MS = 15 * 60 * 1000
const OVERLAP_MS = 30 * DAY_MS
const DEFAULT_HISTORY_MS = 89 * DAY_MS

function dateFrom(params: { run: SyncRun; now: Date }): string | undefined {
  if (params.run.strategy === 'longest') {
    return undefined
  }
  const earliest = params.now.getTime() - DEFAULT_HISTORY_MS
  const overlap = (params.run.latestBookedDate?.getTime() ?? 0) - OVERLAP_MS
  const oldestPending = params.run.oldestPendingDate?.getTime() ?? overlap
  return dateFromEpoch(Math.max(earliest, Math.min(overlap, oldestPending))).toISOString().slice(0, 10)
}

/** Fetches every page and writes a single account's complete operation batch.
 * @param params Account identity, optional expected consent and application dependencies.
 * @returns Sync counts or a safe refusal or failure code.
 */
export async function syncBankAccount(params: {
  accountId: string
  connectionId?: string
  userAgent?: string
  bank: BankClient
  repository: SyncRepository
  clock: DateProvider
}): Promise<{ ok: true; counts: SyncCounts } | { ok: false; code: SyncErrorCode }> {
  const { bank, clock, repository } = params
  const now = clock.now()
  let run: SyncRun | undefined
  try {
    const started = await repository.start({
      accountId: params.accountId,
      connectionId: params.connectionId,
      now,
      staleBefore: dateFromEpoch(now.getTime() - STALE_SYNC_RUN_MS),
    })
    if (!started.ok) {
      return started
    }
    run = started.run
    if (run.strategy === 'default' && run.lastBookedSyncAt !== null
      && run.lastBookedSyncAt.getTime() < now.getTime() - DEFAULT_HISTORY_MS) {
      await repository.fail({ run, code: 'RECONNECT_REQUIRED', now: clock.now() })
      return { ok: false, code: 'RECONNECT_REQUIRED' }
    }

    const from = dateFrom({ run, now })
    const batch = await bank.fetchTransactions({
      accountId: run.uid,
      strategy: run.strategy,
      dateFrom: from,
      userAgent: params.userAgent,
    })
    const counts = await repository.succeed({ run, batch, pendingFrom: from === undefined ? undefined : dateFromIso(from), now: clock.now() })
    if (counts === null) {
      return { ok: false, code: 'SYNC_INTERRUPTED' }
    }
    return { ok: true, counts }
  } catch (error) {
    const code = bankSyncErrorCode(error)
    if (run !== undefined) {
      try {
        await repository.fail({ run, code, now: clock.now() })
      } catch (storageError) {
        return { ok: false, code: bankSyncErrorCode(storageError) }
      }
    }
    return { ok: false, code }
  }
}
