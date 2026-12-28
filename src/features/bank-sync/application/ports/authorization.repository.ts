import type { BankSession } from '@/features/bank-sync/application/ports/bank-client'

/** The requested or assigned account classification. */
export type AccountKind = 'personal' | 'professional'

/** A single-use authorization attempt. */
export interface AuthorizationAttempt {
  readonly stateHash: string
  readonly requestedKind: AccountKind
  readonly createdAt: Date
  readonly expiresAt: Date
}

/** The account and consent used to start a background sync. */
export interface ConnectedAccount {
  readonly accountId: string
  readonly connectionId: string
}

/** Persists authorization attempts and successful sessions. */
export interface AuthorizationRepository {
  /** @param attempt The hashed state and its validity window. */
  createAttempt(attempt: AuthorizationAttempt): Promise<void>
  /** @param params The hashed callback state and current time.
   * @returns The request kind if this call consumed a live attempt. */
  consumeAttempt(params: { stateHash: string; now: Date }): Promise<AccountKind | null>
  /** @param params The authorized accounts and original request kind.
   * @returns The retained account identities and their new connection. */
  saveAuthorization(params: { session: BankSession; requestedKind: AccountKind; now: Date }): Promise<readonly ConnectedAccount[]>
}
