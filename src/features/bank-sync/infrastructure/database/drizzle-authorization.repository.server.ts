import { and, eq, gt, isNull } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { hasConflictingIncomeLink } from '@/features/bank-sync/infrastructure/database/has-conflicting-income-link.server'
import type { AuthorizationRepository, ConnectedAccount } from '@/features/bank-sync/application/ports/authorization.repository'
import { StorageError } from '@/shared/database/storage-error'
import { accounts, authAttempts, connections, syncRuns } from '@/shared/database/bank-sync-schema.server'
import { databaseOperation } from '@/shared/database/database-operation.server'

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
      const connected = new Map<string, ConnectedAccount>()
      for (const { kind, ...account } of linked) {
        const updated = {
          ...account,
          connectionId: connection.id,
          kind: kind ?? requestedKind,
          needsFullHistory: true,
        }
        const [inserted] = await tx.insert(accounts).values(updated)
          .onConflictDoNothing({ target: accounts.identificationHash }).returning({ id: accounts.id })
        let accountId = inserted?.id
        let kindPreservedForIncome = false
        if (!accountId) {
          const [current] = await tx.select({ id: accounts.id, kind: accounts.kind, setByOwner: accounts.kindSetByOwner })
            .from(accounts).where(eq(accounts.identificationHash, account.identificationHash)).for('update')
          if (!current) {
            throw new StorageError()
          }
          accountId = current.id
          kindPreservedForIncome = current.kind !== updated.kind
            && await hasConflictingIncomeLink({ db: tx, accountId, kind: updated.kind })
          await tx.update(accounts).set({
            ...updated, kind: current.setByOwner || kindPreservedForIncome ? current.kind : updated.kind,
          }).where(eq(accounts.id, accountId))
        }
        await tx.update(syncRuns).set({ status: 'interrupted', finishedAt: now })
          .where(and(eq(syncRuns.accountId, accountId), eq(syncRuns.status, 'running')))
        connected.set(accountId, {
          accountId, connectionId: connection.id,
          ...(kindPreservedForIncome || connected.get(accountId)?.kindPreservedForIncome ? { kindPreservedForIncome: true } : {}),
        })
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
