import type { AuthorizationRepository } from '@/features/bank-sync/application/ports/authorization.repository'
import type { AuthorizationStateProvider } from '@/features/bank-sync/application/ports/authorization-state.provider'
import type { BankAccessCloser } from '@/features/bank-sync/application/ports/bank-access.repository'
import { StorageError } from '@/features/bank-sync/application/ports/storage-error'
import type { BankClient } from '@/features/bank-sync/application/ports/bank-client'
import type { DateProvider } from '@/shared/providers/date.provider'

async function closeUnsavedAccess(params: { closer: BankAccessCloser; sessionId: string }): Promise<boolean> {
  try {
    await params.closer.closeSession(params.sessionId)
    return true
  } catch {
    return false
  }
}

/** Consumes the matching state before exchanging a callback code.
 * @param params The callback and its application dependencies.
 * @returns The connected accounts or a safe refusal.
 * @throws BankClientError or StorageError if the callback cannot complete.
 */
export async function completeBankAuthorization(params: {
  state?: string
  code?: string
  bankCancelled: boolean
  userAgent?: string
  bank: BankClient
  accessCloser: BankAccessCloser
  repository: AuthorizationRepository
  stateProvider: AuthorizationStateProvider
  clock: DateProvider
}) {
  if (!params.state) {
    return { ok: false, code: 'INVALID_STATE' } as const
  }
  const requestedKind = await params.repository.consumeAttempt({
    stateHash: params.stateProvider.digest(params.state),
    now: params.clock.now(),
  })
  if (requestedKind === null) {
    return { ok: false, code: 'INVALID_STATE' } as const
  }
  if (params.bankCancelled || !params.code) {
    return { ok: false, code: 'AUTHORIZATION_NOT_PROVIDED' } as const
  }
  const session = await params.bank.exchangeCode({ code: params.code, userAgent: params.userAgent })
  const cleanup = { closer: params.accessCloser, sessionId: session.sessionId }
  if (session.accounts.length === 0) {
    const closed = await closeUnsavedAccess(cleanup)
    return { ok: false, code: 'NO_ACCOUNTS_ADDED', accessMayBeOpen: !closed } as const
  }
  try {
    const accounts = await params.repository.saveAuthorization({ session, requestedKind, now: params.clock.now() })
    return { ok: true, accounts } as const
  } catch (error) {
    const closed = error instanceof StorageError && error.commitNotAttempted && await closeUnsavedAccess(cleanup)
    return { ok: false, code: 'DATABASE_ERROR', accessMayBeOpen: !closed } as const
  }
}
