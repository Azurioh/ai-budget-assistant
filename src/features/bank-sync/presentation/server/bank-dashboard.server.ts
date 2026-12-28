import { z } from 'zod'
import { bankSyncErrorCode } from '@/features/bank-sync/application/bank-sync-error-code'
import { correctBankAccountKind } from '@/features/bank-sync/application/correct-bank-account-kind'
import { readBankDashboard } from '@/features/bank-sync/application/read-bank-dashboard'
import { getBankSyncModule } from '@/features/bank-sync/infrastructure/di/bank-sync.module.server'
import { hasInitialSyncs } from '@/features/bank-sync/presentation/server/bank-callback.server'
import { logEvent } from '@/shared/logging/logger.server'

const dashboardInput = z.object({ account: z.uuid().optional(), page: z.int().positive() })
const correctionInput = z.object({ accountId: z.uuid(), kind: z.enum(['personal', 'professional']) })
const FIRST_PAGE = 1

/** @param data The requested account filter and page.
 * @returns A protected dashboard snapshot or a safe error code.
 */
export async function handleReadBankDashboard(data: unknown) {
  const input = dashboardInput.safeParse(data ?? { page: FIRST_PAGE })
  if (!input.success) {
    return { ok: false, code: 'INVALID_INPUT' } as const
  }
  try {
    const { dashboard: repository, clock } = getBankSyncModule()
    const initialSyncsAtReadStart = hasInitialSyncs()
    const dashboard = await readBankDashboard({ query: input.data, repository, clock })
    const syncing = initialSyncsAtReadStart || hasInitialSyncs()
      || dashboard.accounts.some(({ lastRun }) => lastRun?.status === 'running')
    return { ok: true, dashboard, syncing } as const
  } catch (error) {
    const code = bankSyncErrorCode(error)
    logEvent({ event: 'bank_dashboard_failed', errorCode: code })
    return { ok: false, code: 'BANK_DATA_UNAVAILABLE' } as const
  }
}

/** @param data The account and its corrected kind.
 * @returns The write result or a safe error code.
 */
export async function handleCorrectBankAccountKind(data: unknown) {
  const input = correctionInput.safeParse(data)
  if (!input.success) {
    return { ok: false, code: 'INVALID_INPUT' } as const
  }
  try {
    const { dashboard: repository } = getBankSyncModule()
    const saved = await correctBankAccountKind({ ...input.data, repository })
    if (saved === 'linked-income') {
      return { ok: false, code: 'ACCOUNT_KIND_LINKED_INCOME' } as const
    }
    if (saved === 'not-found') {
      return { ok: false, code: 'ACCOUNT_NOT_FOUND' } as const
    }
    return { ok: true } as const
  } catch (error) {
    const code = bankSyncErrorCode(error)
    logEvent({ event: 'bank_kind_correction_failed', errorCode: code })
    return { ok: false, code } as const
  }
}
