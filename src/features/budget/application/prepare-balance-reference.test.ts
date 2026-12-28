import { expect, it, vi } from 'vitest'
import { prepareBalanceReference } from '@/features/budget/application/prepare-balance-reference'
import { instant } from '@/features/budget/domain/budget-fixtures'

const EARLIER = instant('2026-10-14T11:00:00Z')
const LATEST = instant('2026-10-14T12:05:00Z')

it('reads the latest server reference even if no sync is due and freezes it for this edit', async () => {
  const read = vi.fn().mockResolvedValue({ lastBookedSyncAt: LATEST, needsBalanceSync: false, version: 2 })
  const sync = vi.fn()
  const opened = await prepareBalanceReference({ read, sync })
  read.mockResolvedValue({ lastBookedSyncAt: EARLIER, needsBalanceSync: true, version: 1 })
  expect(opened).toMatchObject({ reference: LATEST, syncFailed: false, state: { version: 2 } })
  expect(read).toHaveBeenCalledOnce()
  expect(sync).not.toHaveBeenCalled()
})

it('syncs a stale server reference and reads the successful sync before opening', async () => {
  const read = vi.fn()
    .mockResolvedValueOnce({ lastBookedSyncAt: EARLIER, needsBalanceSync: true, version: 1 })
    .mockResolvedValueOnce({ lastBookedSyncAt: LATEST, needsBalanceSync: false, version: 2 })
  const sync = vi.fn().mockResolvedValue(true)
  await expect(prepareBalanceReference({ read, sync })).resolves.toMatchObject({ reference: LATEST, syncFailed: false, state: { version: 2 } })
  expect(read).toHaveBeenCalledTimes(2)
  expect(sync).toHaveBeenCalledOnce()
})

it('allows entry using the just-read reference when the sync fails', async () => {
  const read = vi.fn().mockResolvedValue({ lastBookedSyncAt: EARLIER, needsBalanceSync: true, version: 1 })
  const sync = vi.fn().mockRejectedValue(undefined)
  await expect(prepareBalanceReference({ read, sync })).resolves.toMatchObject({ reference: EARLIER, syncFailed: true, state: { version: 1 } })
  expect(read).toHaveBeenCalledOnce()
})
