import { and, eq, gt, ne } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import type { BankAccessRepository } from '@/features/bank-sync/application/ports/bank-access.repository'
import { connections } from '@/features/bank-sync/infrastructure/database/bank-sync-schema.server'
import { databaseOperation } from '@/features/bank-sync/infrastructure/database/database-operation.server'

/** PostgreSQL adapter for bank access closure. */
export class DrizzleBankAccessRepository implements BankAccessRepository {
  /** @param db The PostgreSQL database handle. */
  constructor(private readonly db: NodePgDatabase) {}

  /** @inheritdoc */
  listOpen(now: Date) {
    return databaseOperation(() => this.db.select({ id: connections.id, sessionId: connections.sessionId })
      .from(connections).where(and(ne(connections.status, 'closed'), gt(connections.validUntil, now))))
  }

  /** @inheritdoc */
  markClosed(id: string) {
    return databaseOperation(async () => {
      await this.db.update(connections).set({ status: 'closed' }).where(eq(connections.id, id))
    })
  }
}
