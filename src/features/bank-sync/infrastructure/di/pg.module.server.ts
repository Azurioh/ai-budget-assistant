import { drizzle } from 'drizzle-orm/node-postgres'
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
} {
  const db = drizzle({ client: createPostgresPool(env.DATABASE_URL) })
  return {
    authorization: new DrizzleAuthorizationRepository(db),
    sync: new DrizzleSyncRepository(db),
  }
}
