import { drizzle } from 'drizzle-orm/node-postgres'
import { DrizzleBudgetRepository } from '@/features/budget/infrastructure/drizzle-budget.repository.server'
import { getRuntimeConfig } from '@/shared/config/runtime-config.server'
import { createPostgresPool } from '@/shared/database/postgres-pool.server'
import { realDateProvider } from '@/shared/providers/real-date.provider'

/** @param env Validated PostgreSQL configuration.
 * @returns Budget storage and the server clock.
 */
export function buildBudgetModule(env: { DATABASE_URL: string }) {
  const pool = createPostgresPool(env.DATABASE_URL)
  return { repository: new DrizzleBudgetRepository(drizzle({ client: pool })), clock: realDateProvider }
}

let budgetModule: ReturnType<typeof buildBudgetModule> | undefined

/** @returns The lazy server-only budget dependencies. */
export function getBudgetModule() {
  budgetModule ??= buildBudgetModule(getRuntimeConfig())
  return budgetModule
}
