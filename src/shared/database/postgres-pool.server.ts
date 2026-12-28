import { Pool } from 'pg'
import { logEvent } from '@/shared/logging/logger.server'

const CONNECT_TIMEOUT_MS = 5_000

/** Creates a lazy PostgreSQL pool with safe diagnostics for idle client errors.
 * @param connectionString The validated database connection URL.
 * @returns The PostgreSQL pool for database adapters.
 */
export function createPostgresPool(connectionString: string): Pool {
  const pool = new Pool({ connectionString, connectionTimeoutMillis: CONNECT_TIMEOUT_MS })
  pool.on('error', () => logEvent({ event: 'database_pool_failed', errorCode: 'DATABASE_ERROR' }))
  return pool
}
