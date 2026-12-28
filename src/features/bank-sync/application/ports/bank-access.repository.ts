/** An unexpired access that should be closed before its local data is wiped. */
export interface OpenBankAccess {
  readonly id: string
  readonly sessionId: string
}

/** Looks up and records consent closures. */
export interface BankAccessRepository {
  /**
   * @param now Current time, used to exclude accesses past their expiry.
   * @returns Sessions that may still be open.
   * @throws StorageError if the lookup fails.
   */
  listOpen(now: Date): Promise<readonly OpenBankAccess[]>

  /**
   * @param id Internal connection identifier.
   * @throws StorageError if the update fails.
   */
  markClosed(id: string): Promise<void>
}

/** Closes a session at the bank access provider. */
export interface BankAccessCloser {
  /**
   * @param sessionId Previously authorized session ID.
   * @throws BankClientError when the session could not be closed.
   */
  closeSession(sessionId: string): Promise<void>
}
