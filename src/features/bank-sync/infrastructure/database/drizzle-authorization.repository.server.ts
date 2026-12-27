import { and, eq, gt, isNull, sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import type { AuthorizationRepository } from '@/features/bank-sync/application/ports/authorization.repository'
import { StorageError } from '@/features/bank-sync/application/ports/storage-error'
import { accounts, authAttempts, connections, syncRuns } from '@/features/bank-sync/infrastructure/database/bank-sync-schema.server'
import { databaseOperation } from '@/features/bank-sync/infrastructure/database/database-operation.server'

/** PostgreSQL adapter for one-time attempts and atomic connection updates. */
export class DrizzleAuthorizationRepository implements AuthorizationRepository {
  /** @param db The PostgreSQL database handle. */
  constructor(private readonly db: NodePgDatabase) {}

  /** @inheritdoc */
  createAttempt(attempt: Parameters<AuthorizationRepository['createAttempt']>[0]) {
    return databaseOperation(async () => {
      await this.db.insert(authAttempts).values(attempt)
    })
  }

  /** @inheritdoc */
  consumeAttempt({ stateHash, now }: Parameters<AuthorizationRepository['consumeAttempt']>[0]) {
    return databaseOperation(async () => {
      const [attempt] = await this.db.update(authAttempts).set({ consumedAt: now })
        .where(and(eq(authAttempts.stateHash, stateHash), isNull(authAttempts.consumedAt), gt(authAttempts.expiresAt, now)))
        .returning({ requestedKind: authAttempts.requestedKind })
      return attempt?.requestedKind ?? null
    })
  }

  /** @inheritdoc */
  saveAuthorization({ session, requestedKind, now }: Parameters<AuthorizationRepository['saveAuthorization']>[0]) {
    let commitNotAttempted = true
    return this.db.transaction(async (tx) => {
      const [connection] = await tx.insert(connections).values({
        sessionId: session.sessionId,
        validUntil: session.validUntil,
        requestedKind,
        createdAt: now,
      }).returning({ id: connections.id })
      if (connection === undefined) {
        throw new StorageError()
      }

      // Acquire account locks in the same order if callbacks overlap.
      const linked = session.accounts.toSorted((a, b) => a.identificationHash.localeCompare(b.identificationHash))
      const connected = new Map<string, { accountId: string; connectionId: string }>()
      for (const { kind, ...account } of linked) {
        const updated = {
          ...account,
          connectionId: connection.id,
          kind: kind ?? requestedKind,
          needsFullHistory: true,
        }
        const [saved] = await tx.insert(accounts).values(updated)
          .onConflictDoUpdate({
            target: accounts.identificationHash,
            set: {
              ...updated,
              kind: sql`case when ${accounts.kindSetByOwner} then ${accounts.kind} else excluded.kind end`,
            },
          })
          .returning({ id: accounts.id })
        if (saved === undefined) {
          throw new StorageError()
        }
        await tx.update(syncRuns).set({ status: 'interrupted', finishedAt: now })
          .where(and(eq(syncRuns.accountId, saved.id), eq(syncRuns.status, 'running')))
        connected.set(saved.id, { accountId: saved.id, connectionId: connection.id })
      }
      const result = [...connected.values()]
      // Drizzle attempts the commit after this callback returns.
      commitNotAttempted = false
      return result
    }).catch(() => {
      throw new StorageError(commitNotAttempted)
    })
  }
}
