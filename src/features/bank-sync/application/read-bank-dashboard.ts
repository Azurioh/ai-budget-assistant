import type { BankDashboardRepository, DashboardQuery } from '@/features/bank-sync/application/ports/bank-dashboard.repository'
import { STALE_SYNC_RUN_MS } from '@/features/bank-sync/application/sync-bank-account'
import type { DateProvider } from '@/shared/providers/date.provider'
import { dateFromEpoch } from '@/shared/providers/real-date.provider'

/**
 * @param params The owner filter, clock and read repository.
 * @returns Accounts, observations and one transaction page.
 * @throws StorageError if reading the dashboard fails.
 */
export function readBankDashboard(params: { query: DashboardQuery; clock: DateProvider; repository: BankDashboardRepository }) {
  const now = params.clock.now()
  return params.repository.read({ query: params.query, now, staleBefore: dateFromEpoch(now.getTime() - STALE_SYNC_RUN_MS) })
}
