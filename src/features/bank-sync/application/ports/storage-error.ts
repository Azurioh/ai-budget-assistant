/** A database failure with a message that cannot contain query details. */
export class StorageError extends Error {
  /** Creates the safe error reported by storage adapters. */
  constructor() {
    super('Bank sync storage failed')
    this.name = 'StorageError'
  }
}
