/** Documented Enable Banking error codes relevant to account access and transactions. */
export const BANK_RESPONSE_CODES = [
  'ACCESS_DENIED',
  'ACCOUNT_DOES_NOT_EXIST',
  'ALREADY_AUTHORIZED',
  'ASPSP_ACCOUNT_NOT_ACCESSIBLE',
  'ASPSP_ERROR',
  'ASPSP_PSU_ACTION_REQUIRED',
  'ASPSP_RATE_LIMIT_EXCEEDED',
  'ASPSP_TIMEOUT',
  'AUTHORIZATION_NOT_PROVIDED',
  'CLOSED_SESSION',
  'DATE_FROM_IN_FUTURE',
  'DATE_TO_WITHOUT_DATE_FROM',
  'EXPIRED_AUTHORIZATION_CODE',
  'EXPIRED_SESSION',
  'INVALID_ACCOUNT_ID',
  'INVALID_HOST',
  'NO_ACCOUNTS_ADDED',
  'PSU_HEADER_INVALID',
  'PSU_HEADER_NOT_PROVIDED',
  'REDIRECT_URI_NOT_ALLOWED',
  'REVOKED_SESSION',
  'SESSION_DOES_NOT_EXIST',
  'UNAUTHORIZED_ACCESS',
  'UNAUTHORIZED_IP',
  'WRONG_ASPSP_PROVIDED',
  'WRONG_AUTHORIZATION_CODE',
  'WRONG_CONTINUATION_KEY',
  'WRONG_CREDENTIALS_PROVIDED',
  'WRONG_DATE_INTERVAL',
  'WRONG_REQUEST_PARAMETERS',
  'WRONG_SESSION_STATUS',
  'WRONG_TRANSACTIONS_PERIOD',
] as const

/** Errors the application may handle without inspecting bank-provided data. */
export type BankErrorCode =
  | (typeof BANK_RESPONSE_CODES)[number]
  | 'UNKNOWN'
  | 'INVALID_RESPONSE'
  | 'ACCESS_MAY_BE_OPEN'
  | 'NETWORK_ERROR'
  | 'REQUEST_TIMEOUT'
  | 'SIGNING_KEY_INVALID'
  | 'PAGE_LIMIT'
  | 'SYNC_DATA_LIMIT'
  | 'TIME_LIMIT'
  | 'REPEATED_CONTINUATION_KEY'

/** A safe failure carrying an allowlisted code and any HTTP status. */
export class BankClientError extends Error {
  readonly status: number | null
  readonly code: BankErrorCode
  readonly accessMayBeOpen: boolean

  /** @param params The safe bank error code, HTTP status and possible open-access flag. */
  constructor(params: { code: BankErrorCode; status?: number; accessMayBeOpen?: boolean }) {
    super(`Bank request failed (${params.code})`)
    this.name = 'BankClientError'
    this.status = params.status ?? null
    this.code = params.code
    this.accessMayBeOpen = params.accessMayBeOpen ?? false
  }
}
