import { createServerFn } from '@tanstack/react-start'
import { getRequestHeader } from '@tanstack/react-start/server'
import { getBankSyncModule } from '@/features/bank-sync/infrastructure/di/bank-sync.module.server'
import { handleCorrectBankAccountKind, handleReadBankDashboard } from '@/features/bank-sync/presentation/server/bank-dashboard.server'
import { handleStartBankAuthorization } from '@/features/bank-sync/presentation/server/start-bank-authorization.server'
import { handleSyncBankAccount } from '@/features/bank-sync/presentation/server/sync-bank-account.server'

/** Starts bank consent under the global owner and CSRF middleware. */
export const connectBankAccount = createServerFn({ method: 'POST' })
  .validator((data: unknown) => data)
  .handler(({ data }) => handleStartBankAuthorization({
    data, userAgent: getRequestHeader('User-Agent') ?? undefined, getServices: getBankSyncModule,
  }))

/** Runs a manual account sync under the global owner and CSRF middleware. */
export const syncConnectedAccount = createServerFn({ method: 'POST' })
  .validator((data: unknown) => data)
  .handler(({ data }) => handleSyncBankAccount({
    data, userAgent: getRequestHeader('User-Agent') ?? undefined, getServices: getBankSyncModule,
  }))

/** Reads the owner dashboard under the global access middleware. */
export const getBankDashboard = createServerFn({ method: 'GET' })
  .validator((data: unknown) => data)
  .handler(({ data }) => handleReadBankDashboard(data))

/** Records an owner's account kind correction under the access and CSRF middleware. */
export const saveBankAccountKind = createServerFn({ method: 'POST' })
  .validator((data: unknown) => data)
  .handler(({ data }) => handleCorrectBankAccountKind(data))
