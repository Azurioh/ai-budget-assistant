/** A database failure with a message that cannot contain query details. */
export class StorageError extends Error {
  /** @param commitNotAttempted Whether storage established that the transaction could not have committed. */
  constructor(readonly commitNotAttempted = false) {
    super('Bank sync storage failed')
    this.name = 'StorageError'
  }
}
