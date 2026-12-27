import { createFileRoute } from '@tanstack/react-router'
import { getBankSyncModule } from '@/features/bank-sync/infrastructure/di/bank-sync.module.server'
import { handleBankCallback } from '@/features/bank-sync/presentation/server/bank-callback.server'

/** Receives the bank redirect under the global owner access middleware. */
export const Route = createFileRoute('/api/bank/callback')({
  server: {
    handlers: {
      GET: ({ request }) => handleBankCallback({ request, getServices: getBankSyncModule }),
    },
  },
})
