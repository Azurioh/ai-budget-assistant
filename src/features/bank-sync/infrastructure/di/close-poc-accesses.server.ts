import { closeBankAccesses } from '@/features/bank-sync/application/close-bank-accesses'
import { getBankSyncModule } from '@/features/bank-sync/infrastructure/di/bank-sync.module.server'

/** @returns The count of remote closures that failed.
 * @throws StorageError if the open-access count cannot be read.
 */
export async function closePocAccesses(): Promise<number> {
  const module = getBankSyncModule()
  try {
    return await closeBankAccesses({ clock: module.clock, repository: module.access, bank: module.accessCloser })
  } finally {
    await module.closePool()
  }
}
