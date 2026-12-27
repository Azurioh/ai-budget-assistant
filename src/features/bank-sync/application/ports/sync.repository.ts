import type { BankErrorCode } from '@/features/bank-sync/application/ports/bank-client-error'
import type { BankOperationBatch } from '@/features/bank-sync/domain/bank-operation'

/** Refusal and failure codes that are safe to return or store. */
export type SyncErrorCode = BankErrorCode | 'ACCOUNT_NOT_FOUND' | 'SYNC_IN_PROGRESS'
  | 'SYNC_INTERRUPTED' | 'RECONNECT_REQUIRED' | 'DATABASE_ERROR' | 'UNEXPECTED'

/** The information captured when a run acquires its account. */
export interface SyncRun {
  readonly id: string
  readonly accountId: string
  readonly connectionId: string
  readonly uid: string
  readonly strategy: 'longest' | 'default'
  readonly latestBookedDate: Date | null
  readonly oldestPendingDate: Date | null
  readonly lastBookedSyncAt: Date | null
}

/** The result of acquiring a run. */
export type SyncStart = { readonly ok: true; readonly run: SyncRun }
  | { readonly ok: false; readonly code: SyncErrorCode }

/** Counts from a successful atomic write. */
export interface SyncCounts {
  readonly inserted: number
  readonly alreadyKnown: number
  readonly pending: number
}

/** Coordinates sync ownership and writes normalized batches as a unit. */
export interface SyncRepository {
  /** @param params The account, optional expected consent, and acquisition timestamps.
   * @returns The run with its account snapshot or a reason for refusal. */
  start(params: { accountId: string; connectionId?: string; now: Date; staleBefore: Date }): Promise<SyncStart>
  /** @param params The run, complete batch, inclusive fetch lower bound if set, and completion time.
   * @returns The counts, or null if the run no longer owns the account. */
  succeed(params: { run: SyncRun; batch: BankOperationBatch; pendingFrom?: Date; now: Date }): Promise<SyncCounts | null>
  /** @param params A run with its safe failure code and completion time. */
  fail(params: { run: SyncRun; code: SyncErrorCode; now: Date }): Promise<void>
}
