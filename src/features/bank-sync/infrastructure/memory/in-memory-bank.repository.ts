import type { AccountKind, AuthorizationAttempt, AuthorizationRepository, ConnectedAccount } from '@/features/bank-sync/application/ports/authorization.repository'
import type { BankAccountAccess } from '@/features/bank-sync/application/ports/bank-client'
import { StorageError } from '@/features/bank-sync/application/ports/storage-error'
import type { SyncErrorCode, SyncRepository, SyncRun, SyncStart } from '@/features/bank-sync/application/ports/sync.repository'
import type { BankOperation, BookedOperation } from '@/features/bank-sync/domain/bank-operation'

interface MemoryAccount extends BankAccountAccess, ConnectedAccount {
  readonly kind: AccountKind
  readonly kindSetByOwner: boolean
  readonly needsFullHistory: boolean
  readonly lastBookedSyncAt: Date | null
}

type MemoryRun = {
  readonly run: SyncRun
  readonly startedAt: Date
  readonly status: 'running' | 'interrupted' | 'succeeded' | 'failed'
  readonly code?: SyncErrorCode
}

type MemoryOperations = {
  readonly booked: ReadonlyMap<string, BookedOperation>
  readonly pending: readonly (BankOperation & { readonly pendingUnverified?: boolean })[]
}

const EXPIRY_CODES = new Set(['EXPIRED_SESSION', 'CLOSED_SESSION', 'REVOKED_SESSION'])

/** In-process adapter for exercising authorization and sync without I/O. */
export class InMemoryBankRepository implements AuthorizationRepository, SyncRepository {
  readonly attempts = new Map<string, AuthorizationAttempt & { consumedAt: Date | null }>()
  readonly accounts = new Map<string, MemoryAccount>()
  readonly connections = new Map<string, { validUntil: Date; expired: boolean }>()
  readonly runs = new Map<string, MemoryRun>()
  readonly operations = new Map<string, MemoryOperations>()

  /** @param createId A provider for fictional record IDs. */
  constructor(private readonly createId: () => string) {}

  /** @inheritdoc */
  async createAttempt(attempt: AuthorizationAttempt) {
    if (this.attempts.has(attempt.stateHash)) {
      throw new StorageError()
    }
    this.attempts.set(attempt.stateHash, { ...attempt, consumedAt: null })
  }

  /** @inheritdoc */
  async consumeAttempt({ stateHash, now }: Parameters<AuthorizationRepository['consumeAttempt']>[0]) {
    const attempt = this.attempts.get(stateHash)
    if (attempt === undefined || attempt.consumedAt !== null || attempt.expiresAt <= now) {
      return null
    }
    this.attempts.set(stateHash, { ...attempt, consumedAt: now })
    return attempt.requestedKind
  }

  /** @inheritdoc */
  async saveAuthorization({ session, requestedKind }: Parameters<AuthorizationRepository['saveAuthorization']>[0]) {
    const connectionId = this.createId()
    this.connections.set(connectionId, { validUntil: session.validUntil, expired: false })
    const connected = new Map<string, ConnectedAccount>()
    for (const access of session.accounts) {
      const existing = this.accounts.get(access.identificationHash)
      const kindSetByOwner = existing?.kindSetByOwner ?? false
      const accountId = existing?.accountId ?? this.createId()
      const kind = kindSetByOwner && existing ? existing.kind : access.kind ?? requestedKind
      this.accounts.set(access.identificationHash, {
        ...access, accountId, connectionId, kind, kindSetByOwner, needsFullHistory: true,
        lastBookedSyncAt: existing?.lastBookedSyncAt ?? null,
      })
      for (const [id, record] of this.runs) {
        if (record.run.accountId === accountId && record.status === 'running') {
          this.runs.set(id, { ...record, status: 'interrupted' })
        }
      }
      connected.set(accountId, { accountId, connectionId })
    }
    return [...connected.values()]
  }

  private findAccount(accountId: string): MemoryAccount | null {
    return [...this.accounts.values()].find((candidate) => candidate.accountId === accountId) ?? null
  }

  /** @inheritdoc */
  async start({ accountId, connectionId, now, staleBefore }: Parameters<SyncRepository['start']>[0]): Promise<SyncStart> {
    const account = this.findAccount(accountId)
    if (account === null) {
      return { ok: false, code: 'ACCOUNT_NOT_FOUND' }
    }
    if (connectionId !== undefined && account.connectionId !== connectionId) {
      return { ok: false, code: 'SYNC_INTERRUPTED' }
    }
    for (const [id, record] of this.runs) {
      if (record.run.accountId !== accountId || record.status !== 'running') {
        continue
      }
      if (record.startedAt >= staleBefore) {
        return { ok: false, code: 'SYNC_IN_PROGRESS' }
      }
      this.runs.set(id, { ...record, status: 'interrupted' })
    }
    const connection = this.connections.get(account.connectionId)
    if (!connection || connection.expired || connection.validUntil <= now) {
      return { ok: false, code: 'EXPIRED_SESSION' }
    }
    const operations = this.operations.get(accountId)
    let latestBookedDate: Date | null = null
    for (const operation of operations?.booked.values() ?? []) {
      if (latestBookedDate === null || operation.effectiveDate > latestBookedDate) {
        latestBookedDate = operation.effectiveDate
      }
    }
    let oldestPendingDate: Date | null = null
    for (const operation of operations?.pending ?? []) {
      if (oldestPendingDate === null || operation.effectiveDate < oldestPendingDate) {
        oldestPendingDate = operation.effectiveDate
      }
    }
    const run: SyncRun = {
      id: this.createId(), accountId, connectionId: account.connectionId, uid: account.uid,
      strategy: account.needsFullHistory ? 'longest' : 'default',
      lastBookedSyncAt: account.lastBookedSyncAt, latestBookedDate, oldestPendingDate,
    }
    this.runs.set(run.id, { run, startedAt: now, status: 'running' })
    return { ok: true, run }
  }

  /** @inheritdoc */
  async succeed({ run, batch, pendingFrom, now }: Parameters<SyncRepository['succeed']>[0]) {
    const account = this.findAccount(run.accountId)
    const record = this.runs.get(run.id)
    if (account?.connectionId !== run.connectionId || record?.status !== 'running') {
      return null
    }
    const booked = new Map(this.operations.get(run.accountId)?.booked)
    let inserted = 0
    for (const operation of batch.booked) {
      if (!booked.has(operation.dedupKey)) {
        booked.set(operation.dedupKey, operation)
        inserted++
      }
    }
    const retained = pendingFrom === undefined ? [] : (this.operations.get(run.accountId)?.pending ?? [])
      .filter((operation) => operation.effectiveDate < pendingFrom)
      .map((operation) => ({ ...operation, pendingUnverified: true }))
    this.operations.set(run.accountId, { booked, pending: [...retained, ...batch.pending] })
    this.accounts.set(account.identificationHash, { ...account, needsFullHistory: false, lastBookedSyncAt: now })
    this.runs.set(run.id, { ...record, status: 'succeeded' })
    return { inserted, alreadyKnown: batch.booked.length - inserted, pending: batch.pending.length }
  }

  /** @inheritdoc */
  async fail({ run, code }: Parameters<SyncRepository['fail']>[0]) {
    const record = this.runs.get(run.id)
    if (record?.status !== 'running') {
      return
    }
    this.runs.set(run.id, { ...record, status: 'failed', code })
    const connection = this.connections.get(run.connectionId)
    if (connection !== undefined && EXPIRY_CODES.has(code)) {
      this.connections.set(run.connectionId, { ...connection, expired: true })
    }
  }
}
