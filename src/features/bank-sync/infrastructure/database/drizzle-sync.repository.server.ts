import { and, asc, desc, eq, gte, lt } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import type { SyncRepository } from '@/features/bank-sync/application/ports/sync.repository'
import { StorageError } from '@/features/bank-sync/application/ports/storage-error'
import { accounts, connections, syncRuns, transactions } from '@/features/bank-sync/infrastructure/database/bank-sync-schema.server'
import { databaseOperation } from '@/features/bank-sync/infrastructure/database/database-operation.server'
import { toOperationRow } from '@/features/bank-sync/infrastructure/database/operation-row.mapper.server'

const INSERT_BATCH_SIZE = 1_000
const EXPIRY_CODES = new Set(['EXPIRED_SESSION', 'CLOSED_SESSION', 'REVOKED_SESSION'])

/** PostgreSQL adapter for sync ownership and atomic transaction batches. */
export class DrizzleSyncRepository implements SyncRepository {
  /** @param db The PostgreSQL database handle. */
  constructor(private readonly db: NodePgDatabase) {}

  /** @inheritdoc */
  start({ accountId, connectionId, now, staleBefore }: Parameters<SyncRepository['start']>[0]) {
    return databaseOperation(() => this.db.transaction(async (tx) => {
      const [account] = await tx.select({
        uid: accounts.uid,
        connectionId: accounts.connectionId,
        needsFullHistory: accounts.needsFullHistory,
        lastBookedSyncAt: accounts.lastBookedSyncAt,
        connectionStatus: connections.status,
        validUntil: connections.validUntil,
      }).from(accounts).innerJoin(connections, eq(connections.id, accounts.connectionId))
        .where(eq(accounts.id, accountId)).for('update', { of: accounts })
      if (account === undefined) {
        return { ok: false, code: 'ACCOUNT_NOT_FOUND' } as const
      }
      if (connectionId !== undefined && account.connectionId !== connectionId) {
        return { ok: false, code: 'SYNC_INTERRUPTED' } as const
      }
      await tx.update(syncRuns).set({ status: 'interrupted', finishedAt: now })
        .where(and(eq(syncRuns.accountId, accountId), eq(syncRuns.status, 'running'), lt(syncRuns.startedAt, staleBefore)))
      const [running] = await tx.select({ id: syncRuns.id }).from(syncRuns)
        .where(and(eq(syncRuns.accountId, accountId), eq(syncRuns.status, 'running')))
      if (running !== undefined) {
        return { ok: false, code: 'SYNC_IN_PROGRESS' } as const
      }
      if (account.connectionStatus !== 'active' || account.validUntil <= now) {
        await tx.update(connections).set({ status: 'expired' })
          .where(and(eq(connections.id, account.connectionId), eq(connections.status, 'active')))
        return { ok: false, code: 'EXPIRED_SESSION' } as const
      }
      const strategy = account.needsFullHistory ? 'longest' : 'default'
      const [latest] = await tx.select({ date: transactions.effectiveDate }).from(transactions)
        .where(and(eq(transactions.accountId, accountId), eq(transactions.status, 'booked')))
        .orderBy(desc(transactions.effectiveDate)).limit(1)
      const [oldestPending] = await tx.select({ date: transactions.effectiveDate }).from(transactions)
        .where(and(eq(transactions.accountId, accountId), eq(transactions.status, 'pending')))
        .orderBy(asc(transactions.effectiveDate)).limit(1)
      const [run] = await tx.insert(syncRuns).values({ accountId, strategy, status: 'running', startedAt: now })
        .returning({ id: syncRuns.id })
      if (run === undefined) {
        throw new StorageError()
      }
      return { ok: true, run: {
        id: run.id,
        accountId,
        connectionId: account.connectionId,
        uid: account.uid,
        strategy,
        latestBookedDate: latest?.date ?? null,
        oldestPendingDate: oldestPending?.date ?? null,
        lastBookedSyncAt: account.lastBookedSyncAt,
      } } as const
    }))
  }

  /** @inheritdoc */
  succeed({ run, batch, pendingFrom, now }: Parameters<SyncRepository['succeed']>[0]) {
    return databaseOperation(() => this.db.transaction(async (tx) => {
      const [account] = await tx.select({ id: accounts.id }).from(accounts)
        .where(and(eq(accounts.id, run.accountId), eq(accounts.connectionId, run.connectionId))).for('update')
      if (account === undefined) {
        return null
      }
      const [running] = await tx.select({ id: syncRuns.id }).from(syncRuns)
        .where(and(eq(syncRuns.id, run.id), eq(syncRuns.accountId, run.accountId), eq(syncRuns.status, 'running')))
      if (running === undefined) {
        return null
      }

      const pending = and(eq(transactions.accountId, run.accountId), eq(transactions.status, 'pending'))
      if (pendingFrom !== undefined) {
        await tx.update(transactions).set({ pendingUnverified: true })
          .where(and(pending, lt(transactions.effectiveDate, pendingFrom)))
      }
      await tx.delete(transactions).where(and(pending,
        pendingFrom === undefined ? undefined : gte(transactions.effectiveDate, pendingFrom)))
      let inserted = 0
      for (let offset = 0; offset < batch.booked.length; offset += INSERT_BATCH_SIZE) {
        const bookedRows = batch.booked.slice(offset, offset + INSERT_BATCH_SIZE)
          .map(({ dedupKey, ...operation }) => toOperationRow({ operation, dedupKey, accountId: run.accountId, firstSeenAt: now }))
        const written = await tx.insert(transactions).values(bookedRows).onConflictDoNothing()
          .returning({ id: transactions.id })
        inserted += written.length
      }
      for (let offset = 0; offset < batch.pending.length; offset += INSERT_BATCH_SIZE) {
        const pendingRows = batch.pending.slice(offset, offset + INSERT_BATCH_SIZE)
          .map((operation) => toOperationRow({ operation, accountId: run.accountId, firstSeenAt: now }))
        await tx.insert(transactions).values(pendingRows)
      }
      const counts = { inserted, alreadyKnown: batch.booked.length - inserted, pending: batch.pending.length }
      await tx.update(accounts).set({ needsFullHistory: false, lastBookedSyncAt: now })
        .where(eq(accounts.id, run.accountId))
      await tx.update(syncRuns).set({
        ...counts,
        status: 'succeeded',
        finishedAt: now,
        pages: batch.pages,
        received: batch.received,
        repeatedInFetch: batch.repeatedInFetch,
        ignoredByStatus: batch.ignoredByStatus,
        unreadable: batch.unreadable,
      }).where(eq(syncRuns.id, run.id))
      return counts
    }))
  }

  /** @inheritdoc */
  fail({ run, code, now }: Parameters<SyncRepository['fail']>[0]) {
    return databaseOperation(() => this.db.transaction(async (tx) => {
      await tx.select({ id: accounts.id }).from(accounts).where(eq(accounts.id, run.accountId)).for('update')
      const [failed] = await tx.update(syncRuns).set({ status: 'failed', finishedAt: now, errorCode: code })
        .where(and(eq(syncRuns.id, run.id), eq(syncRuns.accountId, run.accountId), eq(syncRuns.status, 'running')))
        .returning({ id: syncRuns.id })
      if (failed !== undefined && EXPIRY_CODES.has(code)) {
        await tx.update(connections).set({ status: 'expired' })
          .where(and(eq(connections.id, run.connectionId), eq(connections.status, 'active')))
      }
    }))
  }
}
