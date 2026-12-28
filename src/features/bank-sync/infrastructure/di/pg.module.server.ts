import { drizzle } from 'drizzle-orm/node-postgres'
import type { BankAccessRepository } from '@/features/bank-sync/application/ports/bank-access.repository'
import type { BankDashboardRepository } from '@/features/bank-sync/application/ports/bank-dashboard.repository'
import { DrizzleBankAccessRepository } from '@/features/bank-sync/infrastructure/database/drizzle-bank-access.repository.server'
import { DrizzleBankDashboardRepository } from '@/features/bank-sync/infrastructure/database/drizzle-bank-dashboard.repository.server'
import { DrizzleAuthorizationRepository } from '@/features/bank-sync/infrastructure/database/drizzle-authorization.repository.server'
import { DrizzleSyncRepository } from '@/features/bank-sync/infrastructure/database/drizzle-sync.repository.server'
import type { AuthorizationRepository } from '@/features/bank-sync/application/ports/authorization.repository'
import type { SyncRepository } from '@/features/bank-sync/application/ports/sync.repository'
import { createPostgresPool } from '@/shared/database/postgres-pool.server'

/** Builds the bank-sync repositories over a shared lazy pool.
 * @param env The validated database configuration.
 * @returns Only storage port implementations.
 */
export function buildPgModule(env: { DATABASE_URL: string }): {
  authorization: AuthorizationRepository
  sync: SyncRepository
  dashboard: BankDashboardRepository
  access: BankAccessRepository
  closePool: () => Promise<void>
} {
  const pool = createPostgresPool(env.DATABASE_URL)
  const db = drizzle({ client: pool })
  return {
    authorization: new DrizzleAuthorizationRepository(db),
    sync: new DrizzleSyncRepository(db),
    dashboard: new DrizzleBankDashboardRepository(db),
    access: new DrizzleBankAccessRepository(db),
    closePool: () => pool.end(),
  }
}
