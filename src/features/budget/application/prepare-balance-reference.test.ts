import { expect, it, vi } from 'vitest'
import { prepareBalanceReference } from '@/features/budget/application/prepare-balance-reference'
import { instant } from '@/features/budget/domain/budget-fixtures'

const EARLIER = instant('2026-10-14T11:00:00Z')
const LATEST = instant('2026-10-14T12:05:00Z')

it('reads the latest server reference even if no sync is due and freezes it for this edit', async () => {
  const read = vi.fn().mockResolvedValue({ lastBookedSyncAt: LATEST, needsBalanceSync: false })
  const sync = vi.fn()
  const opened = await prepareBalanceReference({ read, sync })
  read.mockResolvedValue({ lastBookedSyncAt: EARLIER, needsBalanceSync: true })
  expect(opened).toEqual({ reference: LATEST, syncFailed: false })
  expect(read).toHaveBeenCalledOnce()
  expect(sync).not.toHaveBeenCalled()
})

it('syncs a stale server reference and reads the successful sync before opening', async () => {
  const read = vi.fn()
    .mockResolvedValueOnce({ lastBookedSyncAt: EARLIER, needsBalanceSync: true })
    .mockResolvedValueOnce({ lastBookedSyncAt: LATEST, needsBalanceSync: false })
  const sync = vi.fn().mockResolvedValue(true)
  await expect(prepareBalanceReference({ read, sync })).resolves.toEqual({ reference: LATEST, syncFailed: false })
  expect(read).toHaveBeenCalledTimes(2)
  expect(sync).toHaveBeenCalledOnce()
})

it('allows entry using the just-read reference when the sync fails', async () => {
  const read = vi.fn().mockResolvedValue({ lastBookedSyncAt: EARLIER, needsBalanceSync: true })
  const sync = vi.fn().mockRejectedValue(undefined)
  await expect(prepareBalanceReference({ read, sync })).resolves.toEqual({ reference: EARLIER, syncFailed: true })
  expect(read).toHaveBeenCalledOnce()
})
