import type { AccountKind } from '@/shared/domain/account-kind'
import type { AuthorizationRepository } from '@/features/bank-sync/application/ports/authorization.repository'
import type { AuthorizationStateProvider } from '@/features/bank-sync/application/ports/authorization-state.provider'
import type { BankClient } from '@/features/bank-sync/application/ports/bank-client'
import { maskIbans } from '@/features/bank-sync/domain/mask-ibans'
import type { DateProvider } from '@/shared/providers/date.provider'
import { dateFromEpoch } from '@/shared/providers/real-date.provider'

const STATE_LIFETIME_MS = 30 * 60 * 1000
const BANK_NAME_HINT = 'CIC'

/** Finds the configured bank and starts its consent flow.
 * @param params The selected kind, request context and application dependencies.
 * @returns A redirect, institution suggestions, or an unsupported-kind error.
 * @throws BankClientError or StorageError when authorization cannot start.
 */
export async function startBankAuthorization(params: {
  kind: AccountKind
  userAgent?: string
  bankName: string
  bank: BankClient
  repository: AuthorizationRepository
  stateProvider: AuthorizationStateProvider
  clock: DateProvider
}) {
  const institutions = await params.bank.listInstitutions(params.userAgent)
  const institution = institutions.find(({ name }) => name === params.bankName)
  if (institution === undefined) {
    const names = institutions.filter(({ name }) => name.toUpperCase().includes(BANK_NAME_HINT))
      .map(({ name }) => maskIbans(name))
    return { ok: true, next: 'choose_institution', names } as const
  }
  const customerType = params.kind === 'professional' ? 'business' : 'personal'
  if (!institution.customerTypes.includes(customerType)) {
    return { ok: false, code: 'UNSUPPORTED_ACCOUNT_KIND' } as const
  }
  const state = params.stateProvider.generate()
  const now = params.clock.now()
  await params.repository.createAttempt({
    stateHash: params.stateProvider.digest(state),
    requestedKind: params.kind,
    createdAt: now,
    expiresAt: dateFromEpoch(now.getTime() + STATE_LIFETIME_MS),
  })
  const url = await params.bank.startAuthorization({
    state,
    customerType,
    maximumConsentValiditySeconds: institution.maximumConsentValiditySeconds,
    userAgent: params.userAgent,
  })
  return { ok: true, next: 'redirect', url } as const
}
