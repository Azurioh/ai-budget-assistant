import { bankSyncErrorCode } from '@/features/bank-sync/application/bank-sync-error-code'
import { BankClientError } from '@/features/bank-sync/application/ports/bank-client-error'
import { completeBankAuthorization } from '@/features/bank-sync/application/complete-bank-authorization'
import type { BankAccessCloser } from '@/features/bank-sync/application/ports/bank-access.repository'
import type { ConnectedAccount } from '@/features/bank-sync/application/ports/authorization.repository'
import { getBankSyncModule } from '@/features/bank-sync/infrastructure/di/bank-sync.module.server'
import { syncBankAccount } from '@/features/bank-sync/application/sync-bank-account'
import { bankErrorMessage } from '@/features/bank-sync/presentation/bank-dashboard-messages'
import { logEvent } from '@/shared/logging/logger.server'

const CALLBACK_HEADERS = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }
const REVOCATION_WARNING = 'L’accès bancaire peut encore être ouvert. Révoquez-le auprès de votre banque ou dans Enable Banking.'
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

const CALLBACK_MESSAGES: Readonly<Record<string, string>> = {
  INVALID_STATE: 'Cette demande de connexion a expiré ou a déjà été utilisée.',
  AUTHORIZATION_NOT_PROVIDED: 'L’autorisation bancaire est manquante ou a été annulée.',
  EXPIRED_AUTHORIZATION_CODE: 'L’autorisation bancaire a expiré avant la fin de la connexion.',
  NO_ACCOUNTS_ADDED: 'La banque n’a renvoyé aucun compte lié. Vérifiez que le compte est lié avant de réessayer.',
}

function callbackError(params: { code: string; status: number; accessMayBeOpen?: boolean }): Response {
  const { code, status, accessMayBeOpen } = params
  const explanation = CALLBACK_MESSAGES[code] ?? bankErrorMessage({ code, fallback: 'Impossible de terminer la connexion bancaire.' })
  const warning = accessMayBeOpen ? `<p>${REVOCATION_WARNING}</p>` : ''
  // Both messages come from internal allowlists, never the callback query or bank response.
  return new Response(`<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Connexion bancaire incomplète</title>
<style>
:root{color-scheme:light dark;color:#0b1714;background:#f0f5f1;font:1rem/1.5 system-ui,sans-serif}
body{margin:21px}a{display:inline-flex;align-items:center;min-height:44px;color:#17594a}
:focus-visible{outline:3px solid currentColor;outline-offset:3px}
@media(prefers-color-scheme:dark){:root{color:#f4f7f5;background:#0b1714}a{color:#f3d250}}
</style></head>
<body><main><h1>Connexion bancaire incomplète</h1><p>${explanation}</p>${warning}
<p><a href="/comptes">Retour aux comptes</a></p></main></body></html>`, {
    status,
    headers: { ...CALLBACK_HEADERS, 'Content-Type': 'text/html; charset=utf-8' },
  })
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
 * @returns A redirect or a response with an allowlisted message.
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
      return callbackError({ code: result.code, status, accessMayBeOpen: result.accessMayBeOpen })
    }
    initialSyncBatches++
    void runFirstSyncs({ services, accounts: result.accounts, userAgent }).catch(() => {
      logEvent({ event: 'bank_sync_failed', errorCode: 'UNEXPECTED' })
    }).finally(() => { initialSyncBatches-- })
    const location = result.accounts.some(({ kindPreservedForIncome }) => kindPreservedForIncome)
      ? '/comptes?typeConserve=1' : '/comptes'
    return new Response(null, { status: SEE_OTHER, headers: { ...CALLBACK_HEADERS, Location: location } })
  } catch (error) {
    const code = bankSyncErrorCode(error)
    const status = code === 'UNEXPECTED' || code === 'DATABASE_ERROR' ? INTERNAL_ERROR : BAD_REQUEST
    logEvent({ event: 'bank_callback_failed', httpStatus: status, errorCode: code })
    return callbackError({
      code,
      status,
      accessMayBeOpen: code === 'ACCESS_MAY_BE_OPEN' || (error instanceof BankClientError && error.accessMayBeOpen),
    })
  }
}
