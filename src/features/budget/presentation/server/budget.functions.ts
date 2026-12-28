import { createServerFn } from '@tanstack/react-start'
import { handleReadBudget, handleWriteBudget } from '@/features/budget/presentation/server/budget.server'

/** Reads the current Paris month under the global owner check. */
export const getBudgetMonth = createServerFn({ method: 'GET' })
  .handler(() => handleReadBudget())

/** Saves validated budget data under the global owner and CSRF checks. */
export const saveBudget = createServerFn({ method: 'POST' })
  .validator((data: unknown) => data)
  .handler(({ data }) => handleWriteBudget({ data }))
