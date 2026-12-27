import { bankSyncErrorCode } from '@/features/bank-sync/application/bank-sync-error-code'
import { BankClientError } from '@/features/bank-sync/application/ports/bank-client-error'
import { completeBankAuthorization } from '@/features/bank-sync/application/complete-bank-authorization'
import type { BankAccessCloser } from '@/features/bank-sync/application/ports/bank-access.repository'
import type { ConnectedAccount } from '@/features/bank-sync/application/ports/authorization.repository'
import { getBankSyncModule } from '@/features/bank-sync/infrastructure/di/bank-sync.module.server'
import { syncBankAccount } from '@/features/bank-sync/application/sync-bank-account'
import { logEvent } from '@/shared/logging/logger.server'

const CALLBACK_HEADERS = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }
const REVOCATION_WARNING = 'Bank access may still be open. Revoke it from your bank or Enable Banking.'
const BAD_REQUEST = 400
const INTERNAL_ERROR = 500
const SEE_OTHER = 303

type CallbackModule = Pick<ReturnType<typeof getBankSyncModule>, 'authorization' | 'bank' | 'clock' | 'stateProvider' | 'sync'>
  & { accessCloser: BankAccessCloser }

let initialSyncBatches = 0

/**
 * @returns Whether this process has first syncs queued or running.
 */
export function hasInitialSyncs(): boolean {
  return initialSyncBatches > 0
}

async function runFirstSyncs(params: { services: CallbackModule; accounts: readonly ConnectedAccount[]; userAgent?: string }) {
  for (const account of params.accounts) {
    const result = await syncBankAccount({
      ...account,
      userAgent: params.userAgent,
      bank: params.services.bank,
      repository: params.services.sync,
      clock: params.services.clock,
    })
    if (!result.ok) {
      logEvent({ event: 'bank_sync_failed', internalId: account.accountId, errorCode: result.code })
    }
  }
}

function readSingle(params: { query: URLSearchParams; key: string }): string | undefined {
  const values = params.query.getAll(params.key)
  if (values.length !== 1) {
    return undefined
  }
  return values[0]
}

/** Handles an owner-authenticated callback and starts first syncs in the background.
 * @param params The callback request and service factory.
 * @returns A redirect or a response with an allowlisted error code.
 */
export async function handleBankCallback(params: { request: Request; getServices: () => CallbackModule }): Promise<Response> {
  try {
    const services = params.getServices()
    const { request } = params
    const query = new URL(request.url).searchParams
    const userAgent = request.headers.get('User-Agent') ?? undefined
    const result = await completeBankAuthorization({
      state: readSingle({ query, key: 'state' }),
      code: readSingle({ query, key: 'code' }),
      bankCancelled: query.has('error') || query.has('error_description'),
      userAgent,
      bank: services.bank,
      accessCloser: services.accessCloser,
      repository: services.authorization,
      clock: services.clock,
      stateProvider: services.stateProvider,
    })
    if (!result.ok) {
      const status = result.code === 'DATABASE_ERROR' ? INTERNAL_ERROR : BAD_REQUEST
      if (result.code === 'DATABASE_ERROR') {
        logEvent({ event: 'bank_callback_failed', httpStatus: status, errorCode: result.code })
      }
      const message = result.accessMayBeOpen ? `${result.code}. ${REVOCATION_WARNING}` : result.code
      return new Response(message, { status, headers: CALLBACK_HEADERS })
    }
    initialSyncBatches++
    void runFirstSyncs({ services, accounts: result.accounts, userAgent }).catch(() => {
      logEvent({ event: 'bank_sync_failed', errorCode: 'UNEXPECTED' })
    }).finally(() => { initialSyncBatches-- })
    return new Response(null, { status: SEE_OTHER, headers: { ...CALLBACK_HEADERS, Location: '/' } })
  } catch (error) {
    const code = bankSyncErrorCode(error)
    const status = code === 'UNEXPECTED' || code === 'DATABASE_ERROR' ? INTERNAL_ERROR : BAD_REQUEST
    logEvent({ event: 'bank_callback_failed', httpStatus: status, errorCode: code })
    if (code === 'ACCESS_MAY_BE_OPEN') {
      return new Response(REVOCATION_WARNING, { status, headers: CALLBACK_HEADERS })
    }
    if (error instanceof BankClientError && error.accessMayBeOpen) {
      return new Response(`${code}. ${REVOCATION_WARNING}`, { status, headers: CALLBACK_HEADERS })
    }
    return new Response(code, { status, headers: CALLBACK_HEADERS })
  }
}
