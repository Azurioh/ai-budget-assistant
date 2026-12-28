const ERROR_MESSAGES: Readonly<Record<string, string>> = {
  ACCOUNT_NOT_FOUND: 'This account could not be found. Refresh the page and try again.',
  ASPSP_PSU_ACTION_REQUIRED: 'Your bank needs you to take action. Check your bank and reconnect the account.',
  ASPSP_RATE_LIMIT_EXCEEDED: 'The bank has limited requests. Wait six hours before trying again.',
  ASPSP_TIMEOUT: 'The bank took too long to respond. Try again.',
  CLOSED_SESSION: 'Bank access is closed. Reconnect the account to sync again.',
  DATABASE_ERROR: 'The local database could not be reached. Check that it is running and try again.',
  EXPIRED_SESSION: 'Bank access has expired. Reconnect the account to sync again.',
  NETWORK_ERROR: 'Could not reach the bank. Try again.',
  PSU_HEADER_NOT_PROVIDED: 'Remove the BANK_PSU_IP setting and restart the app.',
  RECONNECT_REQUIRED: 'The account needs fresh consent. Reconnect it to sync again.',
  REQUEST_TIMEOUT: 'The request took too long. Try again.',
  REVOKED_SESSION: 'Bank access was revoked. Reconnect the account to sync again.',
  SYNC_DATA_LIMIT: 'The bank returned too much data in one sync. No transactions were saved. Try syncing again later.',
  SYNC_IN_PROGRESS: 'A sync is already running for this account.',
  SYNC_INTERRUPTED: 'The previous sync was interrupted. Try again.',
  UNSUPPORTED_ACCOUNT_KIND: 'The bank does not support connecting this kind of account.',
}

/** The owner-facing dashboard load failure. */
export const BANK_DATA_UNAVAILABLE = 'Could not load bank data. Check that the local database is running, then try again.'

/** @param options A possible error code and a fallback for the attempted action.
 * @returns A plain-language message without bank or internal diagnostics.
 */
export function bankErrorMessage(options: { code: string | null; fallback: string }) {
  if (options.code && Object.hasOwn(ERROR_MESSAGES, options.code)) {
    return ERROR_MESSAGES[options.code] ?? options.fallback
  }
  return options.fallback
}
