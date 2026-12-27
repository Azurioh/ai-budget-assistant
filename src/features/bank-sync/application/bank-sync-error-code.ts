import { BankClientError, type BankErrorCode } from '@/features/bank-sync/application/ports/bank-client-error'
import { StorageError } from '@/features/bank-sync/application/ports/storage-error'

/**
 * Maps an exception to its public error code.
 * @param error The caught exception.
 * @returns An allowlisted code.
 */
export function bankSyncErrorCode(error: unknown): BankErrorCode | 'DATABASE_ERROR' | 'UNEXPECTED' {
  if (error instanceof BankClientError) {
    return error.code
  }
  if (error instanceof StorageError) {
    return 'DATABASE_ERROR'
  }
  return 'UNEXPECTED'
}
