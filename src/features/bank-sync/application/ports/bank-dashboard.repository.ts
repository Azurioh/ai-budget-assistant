import type { AccountKind } from '@/features/bank-sync/application/ports/authorization.repository'
import type { IgnoredBankStatus } from '@/features/bank-sync/domain/bank-operation'

/** One page of the owner's transaction history. */
export const TRANSACTIONS_PER_PAGE = 50

/** The account filter and one-based transaction page. */
export interface DashboardQuery {
  readonly account?: string
  readonly page: number
}

/** The most recent attempt, including progress and safe diagnostics. */
export interface DashboardSyncRun {
  readonly status: 'running' | 'succeeded' | 'failed' | 'interrupted'
  readonly startedAt: Date
  readonly finishedAt: Date | null
  readonly pages: number | null
  readonly received: number | null
  readonly inserted: number | null
  readonly alreadyKnown: number | null
  readonly repeatedInFetch: number | null
  readonly pending: number | null
  readonly unreadable: number | null
  readonly errorCode: string | null
}

/** A read-only summary of the stored operations for an account. */
export interface AccountObservations {
  readonly oldestBookedDate: Date | null
  readonly newestBookedDate: Date | null
  readonly historyDays: number | null
  readonly booked: number
  readonly pending: number
  readonly withLabel: number
  readonly withCounterparty: number
  readonly withReference: number
  readonly repeatedReferences: number
  readonly cardByCode: number
  readonly cardByLabel: number
}

/** Account data safe to send to the owner UI. */
export interface DashboardAccount {
  readonly id: string
  readonly kind: AccountKind
  readonly kindSetByOwner: boolean
  readonly ibanLast4: string | null
  readonly cashAccountType: string | null
  readonly product: string | null
  readonly validUntil: Date
  readonly accessActive: boolean
  readonly sharedConnection: boolean
  readonly historyStatus: 'timely' | 'awaiting' | 'inconclusive'
  readonly lastRun: DashboardSyncRun | null
  readonly ignoredByStatus: Readonly<Record<IgnoredBankStatus, number>> | null
  readonly observations: AccountObservations | null
}

/** Transaction fields displayed in the owner UI. */
export interface DashboardTransaction {
  readonly id: string
  readonly accountId: string
  readonly status: 'booked' | 'pending'
  readonly pendingUnverified: boolean
  readonly effectiveDate: Date
  readonly label: string | null
  readonly counterparty: string | null
  readonly amountCents: number
  readonly currency: string
  readonly direction: 'credit' | 'debit'
}

/** A consistent snapshot of accounts and the selected transaction page. */
export interface BankDashboard {
  readonly accounts: readonly DashboardAccount[]
  readonly transactions: readonly DashboardTransaction[]
  readonly page: number
  readonly pageCount: number
}

/** Reads the owner dashboard and records corrections to account kind. */
export interface BankDashboardRepository {
  /**
   * @param params Filter, page and current time.
   * @returns A consistent dashboard snapshot.
   * @throws StorageError if reading fails.
   */
  read(params: { query: DashboardQuery; now: Date; staleBefore: Date }): Promise<BankDashboard>

  /**
   * @param params Internal account identifier and chosen kind.
   * @returns Whether the account exists.
   * @throws StorageError if the update fails.
   */
  correctKind(params: { accountId: string; kind: AccountKind }): Promise<boolean>
}
