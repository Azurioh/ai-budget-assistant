import type { BankAccessCloser, BankAccessRepository } from '@/features/bank-sync/application/ports/bank-access.repository'
import type { DateProvider } from '@/shared/providers/date.provider'

/**
 * @param params Clock, open-access repository and bank access closer.
 * @returns The count of remote closures that failed.
 * @throws StorageError if the open-access count cannot be read.
 */
export async function closeBankAccesses(params: {
  clock: DateProvider
  repository: BankAccessRepository
  bank: BankAccessCloser
}): Promise<number> {
  const accesses = await params.repository.listOpen(params.clock.now())
  let unclosed = 0
  for (const { id, sessionId } of accesses) {
    try {
      await params.bank.closeSession(sessionId)
    } catch {
      unclosed++
      continue
    }
    // Remote closure already succeeded. Persist it so a failed volume deletion can be retried.
    await params.repository.markClosed(id).catch(() => undefined)
  }
  return unclosed
}
