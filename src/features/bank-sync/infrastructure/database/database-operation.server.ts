import { StorageError } from '@/features/bank-sync/application/ports/storage-error'

/** Replaces database failures before query details leave the adapter.
 * @param operation The database operation to execute.
 * @returns Its result.
 * @throws StorageError without the unsafe original error.
 */
export async function databaseOperation<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation()
  } catch {
    throw new StorageError()
  }
}
