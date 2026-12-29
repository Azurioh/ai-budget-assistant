import type { BudgetWriteResult } from '@/features/budget/application/budget-command'
import type { BudgetRepository } from '@/features/budget/application/budget.repository'
import { readBudget } from '@/features/budget/application/read-budget'
import { writeBudget } from '@/features/budget/application/write-budget'
import { getBudgetModule } from '@/features/budget/infrastructure/budget.module.server'
import { parseBudgetMutation } from '@/features/budget/presentation/server/budget-input.server'
import { logEvent } from '@/shared/logging/logger.server'
import type { DateProvider } from '@/shared/providers/date.provider'

type GetServices = () => { repository: BudgetRepository; clock: DateProvider }
const STORAGE_CODE = 'BUDGET_DATA_UNAVAILABLE'

/** @param getServices The lazy budget services.
 * @returns A monthly snapshot or a safe error response.
 */
export async function handleReadBudget(getServices: GetServices = getBudgetModule) {
  try {
    return { ok: true, budget: await readBudget(getServices()) } as const
  } catch {
    logEvent({ event: 'budget_read_failed', errorCode: STORAGE_CODE })
    return { ok: false, code: STORAGE_CODE } as const
  }
}

/** @param params Untrusted command and optional injected server services.
 * @returns Undo data or a safe error response.
 */
export async function handleWriteBudget(params: { data: unknown; getServices?: GetServices }): Promise<BudgetWriteResult> {
  const mutation = parseBudgetMutation(params.data)
  if (mutation === null) {
    return { ok: false, code: 'INVALID_INPUT' }
  }
  try {
    return await writeBudget({ mutation, ...(params.getServices ?? getBudgetModule)() })
  } catch {
    logEvent({ event: 'budget_write_failed', errorCode: STORAGE_CODE })
    return { ok: false, code: STORAGE_CODE }
  }
}
