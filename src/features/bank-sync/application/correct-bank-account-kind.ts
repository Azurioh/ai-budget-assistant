import type { BankDashboardRepository } from '@/features/bank-sync/application/ports/bank-dashboard.repository'

/**
 * @param params The selected account, kind and write repository.
 * @returns Whether the account exists and the correction was saved.
 * @throws StorageError if the correction fails.
 */
export function correctBankAccountKind(params: Parameters<BankDashboardRepository['correctKind']>[0] & {
  repository: BankDashboardRepository
}) {
  return params.repository.correctKind({ accountId: params.accountId, kind: params.kind })
}
