import { expect, it, vi } from 'vitest'
import { closeBankAccesses } from '@/features/bank-sync/application/close-bank-accesses'
import { StorageError } from '@/shared/database/storage-error'
import { wipeBankPoc } from '@/features/bank-sync/application/wipe-bank-poc'
import { SYNC_DATE } from '@/features/bank-sync/infrastructure/memory/bank-fixtures'

const ACCESSES = [{ id: 'one', sessionId: 'session-one' }, { id: 'two', sessionId: 'session-two' }]
const DOCKER = {
  command: 'docker',
  args: ['compose', '--env-file', '/dev/null', '--file', 'compose.yaml', '--project-name', 'budget-poc', 'down', '-v'],
}

function setup(answer: string) {
  return {
    confirm: vi.fn(async () => answer),
    closeAccesses: vi.fn(async () => 0),
    deleteBankData: vi.fn<Parameters<typeof wipeBankPoc>[0]['deleteBankData']>().mockResolvedValue('wiped'),
    runCommand: vi.fn<Parameters<typeof wipeBankPoc>[0]['runCommand']>().mockResolvedValue(undefined),
    write: vi.fn<(message: string) => void>(),
  }
}

it.each(['', 'wipe', ' WIPE', 'WIPE '])('changes nothing for confirmation %j', async (answer) => {
  const effects = setup(answer)
  await expect(wipeBankPoc(effects)).resolves.toBe(0)
  expect(effects.closeAccesses).not.toHaveBeenCalled()
  expect(effects.runCommand).not.toHaveBeenCalled()
  expect(effects.deleteBankData).not.toHaveBeenCalled()
  expect(effects.write).toHaveBeenCalledWith('Wipe cancelled.')
})

it('tries every open access before deleting only the POC volume even if one closure fails', async () => {
  const effects = setup('WIPE ALL')
  const closeSession = vi.fn<(sessionId: string) => Promise<void>>()
    .mockRejectedValueOnce(new TypeError('fictional bank failure')).mockResolvedValueOnce(undefined)
  const markClosed = vi.fn(async (_id: string) => undefined)
  effects.closeAccesses.mockImplementation(() => closeBankAccesses({
    clock: { now: () => SYNC_DATE, monotonicMs: () => 0 },
    repository: { listOpen: async () => ACCESSES, markClosed },
    bank: { closeSession },
  }))

  await expect(wipeBankPoc(effects)).resolves.toBe(0)
  expect(closeSession.mock.calls).toEqual([['session-one'], ['session-two']])
  expect(markClosed.mock.calls).toEqual([['two']])
  expect(effects.runCommand).toHaveBeenCalledExactlyOnceWith(DOCKER)
  expect(closeSession.mock.invocationCallOrder[1]).toBeLessThan(effects.runCommand.mock.invocationCallOrder[0] ?? 0)
  expect(effects.write).toHaveBeenCalledWith('Accesses not closed: 1.')
  expect(effects.write).toHaveBeenCalledWith(expect.stringContaining('until it expires or is revoked'))
})

it('still deletes the volume when access storage is unreachable and reports an unknown count', async () => {
  const effects = setup('WIPE ALL')
  effects.closeAccesses.mockRejectedValue(new StorageError())
  await expect(wipeBankPoc(effects)).resolves.toBe(0)
  expect(effects.runCommand).toHaveBeenCalledExactlyOnceWith(DOCKER)
  expect(effects.write).toHaveBeenCalledWith('Accesses not closed: unknown.')
  expect(effects.write).not.toHaveBeenCalledWith('Accesses not closed: 0.')
  expect(effects.write).toHaveBeenCalledWith(expect.stringMatching(/until it expires or is revoked.*your bank or Enable Banking/))
  expect(effects.write.mock.calls.flat().join(' ')).not.toContain('Bank sync storage failed')
})

it('reports a nonzero exit when Docker cannot remove the volume', async () => {
  const effects = setup('WIPE ALL')
  effects.runCommand.mockRejectedValue(new TypeError('fictional Docker failure'))
  await expect(wipeBankPoc(effects)).resolves.toBe(1)
  expect(effects.write).toHaveBeenCalledWith('Accesses not closed: 0.')
  expect(effects.write).toHaveBeenCalledWith(expect.stringContaining('Could not delete the budget-poc database volume'))
  expect(effects.write).not.toHaveBeenCalledWith('The budget-poc database volume was deleted.')
})


it('wipes only bank data after closing accesses', async () => {
  const effects = setup('WIPE')
  await expect(wipeBankPoc(effects)).resolves.toBe(0)
  expect(effects.deleteBankData).toHaveBeenCalledOnce()
  expect(effects.closeAccesses.mock.invocationCallOrder[0]).toBeLessThan(effects.deleteBankData.mock.invocationCallOrder[0] ?? 0)
  expect(effects.runCommand).not.toHaveBeenCalled()
})

it('keeps bank data when closing fails for WIPE', async () => {
  const effects = setup('WIPE')
  effects.closeAccesses.mockResolvedValue(1)
  await expect(wipeBankPoc(effects)).resolves.toBe(1)
  expect(effects.deleteBankData).not.toHaveBeenCalled()
  expect(effects.runCommand).not.toHaveBeenCalled()
})

it('keeps data when the database cannot be reached to read accesses', async () => {
  const effects = setup('WIPE')
  effects.closeAccesses.mockRejectedValue(new StorageError())
  await expect(wipeBankPoc(effects)).resolves.toBe(1)
  expect(effects.deleteBankData).not.toHaveBeenCalled()
  expect(effects.runCommand).not.toHaveBeenCalled()
})

it('reports a database failure after closing without removing the volume', async () => {
  const effects = setup('WIPE')
  effects.deleteBankData.mockRejectedValue(new StorageError())
  await expect(wipeBankPoc(effects)).resolves.toBe(1)
  expect(effects.runCommand).not.toHaveBeenCalled()
  expect(effects.write).toHaveBeenCalledWith(expect.stringContaining('Could not delete bank data'))
})

it('distinguishes a vacuum failure from failed deletion', async () => {
  const effects = setup('WIPE')
  effects.deleteBankData.mockResolvedValue('vacuum-failed')
  await expect(wipeBankPoc(effects)).resolves.toBe(1)
  expect(effects.write).toHaveBeenCalledWith(expect.stringContaining('Bank data was deleted'))
  expect(effects.runCommand).not.toHaveBeenCalled()
})
