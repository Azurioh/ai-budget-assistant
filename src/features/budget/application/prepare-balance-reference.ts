type BalanceState = { lastBookedSyncAt: Date | null; needsBalanceSync: boolean }

/** @param actions Fresh server read and optional sync for the selected account.
 * @returns The reference to freeze, or null when the account could not be read.
 */
export async function prepareBalanceReference<State extends BalanceState>(actions: {
  read: () => Promise<State | null>
  sync: () => Promise<boolean>
}) {
  const fresh = await actions.read()
  if (!fresh) {
    return null
  }
  if (fresh.needsBalanceSync) {
    try {
      if (await actions.sync()) {
        const updated = await actions.read()
        if (updated?.lastBookedSyncAt && !updated.needsBalanceSync) {
          return { state: updated, reference: updated.lastBookedSyncAt, syncFailed: false }
        }
      }
    } catch {
      return { state: fresh, reference: fresh.lastBookedSyncAt, syncFailed: true }
    }
  }
  return { state: fresh, reference: fresh.lastBookedSyncAt, syncFailed: fresh.needsBalanceSync }
}
