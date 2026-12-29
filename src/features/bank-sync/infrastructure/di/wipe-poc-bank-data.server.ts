import { drizzle } from 'drizzle-orm/node-postgres'
import { deleteBankData } from '@/features/bank-sync/infrastructure/database/delete-bank-data.server'
import { getRuntimeConfig } from '@/shared/config/runtime-config.server'
import { createPostgresPool } from '@/shared/database/postgres-pool.server'

/** @returns The local bank data deletion and compaction result.
 * @throws StorageError if deletion fails.
 */
export async function wipePocBankData() {
  const pool = createPostgresPool(getRuntimeConfig().DATABASE_URL)
  try {
    return await deleteBankData(drizzle({ client: pool }))
  } finally {
    await pool.end()
  }
}
