import type { BankOperationBatch } from '@/features/bank-sync/domain/bank-operation'

/** The type of consent requested from the bank. */
export type BankCustomerType = 'personal' | 'business'

/** The bank consent options relevant to this app. */
export interface BankInstitution {
  readonly name: string
  readonly customerTypes: readonly BankCustomerType[]
  readonly maximumConsentValiditySeconds: number
}

/** The account identifiers and display data retained from consent. */
export interface BankAccountAccess {
  readonly uid: string
  readonly identificationHash: string
  readonly ibanLast4: string | null
  readonly kind: 'personal' | 'professional' | null
  readonly currency: string | null
  readonly product: string | null
  readonly cashAccountType: string | null
}

/** The session and usable accounts returned by the bank. */
export interface BankSession {
  readonly sessionId: string
  readonly validUntil: Date
  readonly accounts: readonly BankAccountAccess[]
}

/** The requested window and browser context for one complete account fetch. */
export interface TransactionQuery {
  readonly accountId: string
  readonly strategy: 'default' | 'longest'
  readonly dateFrom?: string
  readonly dateTo?: string
  readonly userAgent?: string
}

/** The read-only banking operations needed by the sync. */
export interface BankClient {
  /**
   * @param userAgent The current browser's user agent, when available.
   * @returns The available French institutions.
   * @throws BankClientError if the request or response fails.
   */
  listInstitutions(userAgent?: string): Promise<readonly BankInstitution[]>

  /**
   * @param params State, requested customer type, maximum consent duration and browser context.
   * @returns The HTTPS URL at which the owner can authorize access.
   * @throws BankClientError if the request or response fails.
   */
  startAuthorization(params: {
    state: string
    customerType: BankCustomerType
    maximumConsentValiditySeconds: number
    userAgent?: string
  }): Promise<string>

  /**
   * @param params The one-time authorization code and browser context.
   * @returns The authorized session and its usable accounts.
   * @throws BankClientError if the request or response fails.
   */
  exchangeCode(params: { code: string; userAgent?: string }): Promise<BankSession>

  /**
   * @param query The account, requested window and browser context.
   * @returns The normalized operations and counters for the complete window.
   * @throws BankClientError if any page fails or pagination exceeds its limits.
   */
  fetchTransactions(query: TransactionQuery): Promise<BankOperationBatch>
}
