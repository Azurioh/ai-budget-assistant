import { z } from 'zod'
import { bankSyncErrorCode } from '@/features/bank-sync/application/bank-sync-error-code'
import { syncBankAccount } from '@/features/bank-sync/application/sync-bank-account'
import { getBankSyncModule } from '@/features/bank-sync/infrastructure/di/bank-sync.module.server'
import { logEvent } from '@/shared/logging/logger.server'

const syncInput = z.object({ accountId: z.uuid() })
type SyncModule = Pick<ReturnType<typeof getBankSyncModule>, 'bank' | 'clock' | 'sync'>

/** Validates the account selection and runs a manual sync.
 * @param params Submitted input, browser context and service factory.
 * @returns A success result or an allowlisted code.
 */
export async function handleSyncBankAccount(params: {
  data: unknown
  userAgent?: string
  getServices: () => SyncModule
}) {
  const input = syncInput.safeParse(params.data)
  if (!input.success) {
    return { ok: false, code: 'INVALID_INPUT' } as const
  }
  try {
    const { bank, clock, sync } = params.getServices()
    return await syncBankAccount({ ...input.data, userAgent: params.userAgent, bank, clock, repository: sync })
  } catch (error) {
    const code = bankSyncErrorCode(error)
    logEvent({ event: 'bank_sync_failed', errorCode: code })
    return { ok: false, code } as const
  }
}
