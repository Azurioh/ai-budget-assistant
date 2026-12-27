import { z } from 'zod'
import { bankSyncErrorCode } from '@/features/bank-sync/application/bank-sync-error-code'
import { startBankAuthorization } from '@/features/bank-sync/application/start-bank-authorization'
import { getBankSyncModule } from '@/features/bank-sync/infrastructure/di/bank-sync.module.server'
import { logEvent } from '@/shared/logging/logger.server'

const authorizationInput = z.object({ kind: z.enum(['personal', 'professional']) })
type AuthorizationModule = Pick<ReturnType<typeof getBankSyncModule>, 'authorization' | 'bank' | 'clock' | 'stateProvider' | 'bankName'>

/** Validates the input and starts authorization behind the safe server boundary.
 * @param params Submitted input, browser context and service factory.
 * @returns A success result or an allowlisted code.
 */
export async function handleStartBankAuthorization(params: {
  data: unknown
  userAgent?: string
  getServices: () => AuthorizationModule
}) {
  const input = authorizationInput.safeParse(params.data)
  if (!input.success) {
    return { ok: false, code: 'INVALID_INPUT' } as const
  }
  try {
    const services = params.getServices()
    return await startBankAuthorization({
      ...services,
      kind: input.data.kind,
      userAgent: params.userAgent,
      repository: services.authorization,
    })
  } catch (error) {
    const code = bankSyncErrorCode(error)
    logEvent({ event: 'bank_authorization_failed', errorCode: code })
    return { ok: false, code } as const
  }
}
