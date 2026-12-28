import type { BankDashboardRepository } from '@/features/bank-sync/application/ports/bank-dashboard.repository'

/**
 * @param params The selected account, kind and write repository.
 * @returns The correction result or the reason it was refused.
 * @throws StorageError if the correction fails.
 */
export function correctBankAccountKind(params: Parameters<BankDashboardRepository['correctKind']>[0] & {
  repository: BankDashboardRepository
}) {
  return params.repository.correctKind({ accountId: params.accountId, kind: params.kind })
}
