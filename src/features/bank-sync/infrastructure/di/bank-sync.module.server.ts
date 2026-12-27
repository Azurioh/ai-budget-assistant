import { authorizationStateProvider } from '@/features/bank-sync/infrastructure/di/authorization-state.server'
import { buildPgModule } from '@/features/bank-sync/infrastructure/di/pg.module.server'
import { buildEnableBankingModule } from '@/features/bank-sync/infrastructure/enable-banking/enable-banking-client.server'
import { getRuntimeConfig } from '@/shared/config/runtime-config.server'
import { realDateProvider } from '@/shared/providers/real-date.provider'

function buildBankSyncModule(env: ReturnType<typeof getRuntimeConfig>) {
  return {
    ...buildPgModule(env),
    bank: buildEnableBankingModule(),
    bankName: env.BANK_ASPSP_NAME,
    clock: realDateProvider,
    stateProvider: authorizationStateProvider,
  }
}

let module: ReturnType<typeof buildBankSyncModule> | undefined

/** Lazily wires the bank-sync feature's server dependencies.
 * @returns The clock, bank and repository adapters for this process.
 * @throws RuntimeConfigError when required server variables are invalid.
 */
export function getBankSyncModule() {
  module ??= buildBankSyncModule(getRuntimeConfig())
  return module
}
