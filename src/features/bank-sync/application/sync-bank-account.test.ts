import { randomUUID } from 'node:crypto'
import { expect, it, vi } from 'vitest'
import type { BankClient } from '@/features/bank-sync/application/ports/bank-client'
import { BankClientError } from '@/features/bank-sync/application/ports/bank-client-error'
import { syncBankAccount } from '@/features/bank-sync/application/sync-bank-account'
import type { BankOperationBatch } from '@/features/bank-sync/domain/bank-operation'
import {
  BOOKED_OPERATION, FICTIONAL_ACCOUNT, FICTIONAL_SESSION, makeBankBatch, PENDING_OPERATION, SYNC_DATE,
} from '@/features/bank-sync/infrastructure/memory/bank-fixtures'
import { InMemoryBankRepository } from '@/features/bank-sync/infrastructure/memory/in-memory-bank.repository'

const BOOKED = makeBankBatch({ booked: [BOOKED_OPERATION], pending: [] })
const PENDING = makeBankBatch({ booked: [], pending: [PENDING_OPERATION] })
const NEW_UID = 'e3333333-3333-4333-8333-333333333333'

async function setup() {
  const repository = new InMemoryBankRepository(randomUUID)
  const clock = { now: vi.fn(() => SYNC_DATE), monotonicMs: () => 0 }
  const bank = {
    listInstitutions: vi.fn<BankClient['listInstitutions']>(),
    startAuthorization: vi.fn<BankClient['startAuthorization']>(),
    exchangeCode: vi.fn<BankClient['exchangeCode']>(),
    fetchTransactions: vi.fn<BankClient['fetchTransactions']>().mockResolvedValue(BOOKED),
  }
  const [account] = await repository.saveAuthorization({ session: FICTIONAL_SESSION, requestedKind: 'personal', now: SYNC_DATE })
  return { bank, clock, repository, accountId: account?.accountId ?? '' }
}

it('deduplicates repeated history and a reconnect with a new bank UID while keeping the owner classification', async () => {
  const fixture = await setup()
  await expect(syncBankAccount(fixture)).resolves.toEqual({ ok: true, counts: { inserted: 1, alreadyKnown: 0, pending: 0 } })
  await expect(syncBankAccount(fixture)).resolves.toEqual({ ok: true, counts: { inserted: 0, alreadyKnown: 1, pending: 0 } })
  expect(fixture.bank.fetchTransactions).toHaveBeenLastCalledWith({
    accountId: FICTIONAL_ACCOUNT.uid, strategy: 'default', dateFrom: '2026-02-08', userAgent: undefined,
  })
  const { repository, accountId } = fixture
  const account = repository.accounts.get(FICTIONAL_ACCOUNT.identificationHash)
  expect(account).toBeDefined()
  if (account) {
    repository.accounts.set(account.identificationHash, { ...account, kind: 'professional', kindSetByOwner: true })
  }
  const reconnected = await repository.saveAuthorization({
    session: { ...FICTIONAL_SESSION, accounts: [{ ...FICTIONAL_ACCOUNT, uid: NEW_UID, kind: 'personal' }] },
    requestedKind: 'personal',
    now: SYNC_DATE,
  })
  expect(reconnected).toEqual([{ accountId, connectionId: expect.any(String) }])
  expect(repository.accounts.size).toBe(1)
  expect(repository.accounts.get(FICTIONAL_ACCOUNT.identificationHash)).toMatchObject({ kind: 'professional', uid: NEW_UID })
  await expect(syncBankAccount(fixture)).resolves.toEqual({ ok: true, counts: { inserted: 0, alreadyKnown: 1, pending: 0 } })
  expect(fixture.bank.fetchTransactions).toHaveBeenLastCalledWith({
    accountId: NEW_UID, strategy: 'longest', dateFrom: undefined, userAgent: undefined,
  })
})

it('preserves pending rows on failure and replaces them when the operation books', async () => {
  const fixture = await setup()
  fixture.bank.fetchTransactions.mockResolvedValueOnce(PENDING)
    .mockRejectedValueOnce(new BankClientError({ code: 'ASPSP_ERROR' }))
  await expect(syncBankAccount(fixture)).resolves.toEqual({ ok: true, counts: { inserted: 0, alreadyKnown: 0, pending: 1 } })
  await expect(syncBankAccount(fixture)).resolves.toEqual({ ok: false, code: 'ASPSP_ERROR' })
  expect(fixture.repository.operations.get(fixture.accountId)?.pending).toEqual([PENDING_OPERATION])
  await expect(syncBankAccount(fixture)).resolves.toEqual({ ok: true, counts: { inserted: 1, alreadyKnown: 0, pending: 0 } })
  expect(fixture.repository.operations.get(fixture.accountId)).toEqual({
    booked: new Map([[BOOKED_OPERATION.dedupKey, BOOKED_OPERATION]]), pending: [],
  })
})

it('widens date-filtered fetches for holds up to 89 days and drops omitted holds', async () => {
  const fixture = await setup()
  const holds = [
    { ...PENDING_OPERATION, label: 'Within window', effectiveDate: new Date('2026-02-08') },
    { ...PENDING_OPERATION, label: 'Beyond window', effectiveDate: new Date('2025-12-15') },
  ]
  const booked = [{ ...BOOKED_OPERATION, effectiveDate: SYNC_DATE }]
  let pending = holds
  fixture.bank.fetchTransactions.mockImplementation(async ({ dateFrom }) => makeBankBatch({
    booked,
    pending: dateFrom === undefined ? pending : pending.filter((hold) => hold.effectiveDate >= new Date(dateFrom)),
  }))
  await expect(syncBankAccount(fixture)).resolves.toMatchObject({ ok: true, counts: { pending: 2 } })
  await expect(syncBankAccount(fixture)).resolves.toMatchObject({ ok: true, counts: { pending: 1 } })
  expect(fixture.bank.fetchTransactions).toHaveBeenLastCalledWith(expect.objectContaining({ dateFrom: '2025-12-16' }))
  expect(fixture.repository.operations.get(fixture.accountId)?.pending).toEqual([holds[0]])
  pending = []
  await expect(syncBankAccount(fixture)).resolves.toMatchObject({ ok: true, counts: { pending: 0 } })
  expect(fixture.bank.fetchTransactions).toHaveBeenLastCalledWith(expect.objectContaining({ dateFrom: '2026-02-08' }))
  expect(fixture.repository.operations.get(fixture.accountId)?.pending).toEqual([])
})

it('replaces repeated old holds and preserves identical holds within a single response', async () => {
  const fixture = await setup()
  const oldHold = { ...PENDING_OPERATION, effectiveDate: new Date('2025-11-01') }
  const responses = [[oldHold], [oldHold], [oldHold], [oldHold, oldHold], []]
  for (const pending of responses) {
    fixture.bank.fetchTransactions.mockResolvedValueOnce(makeBankBatch({ booked: [], pending }))
    await expect(syncBankAccount(fixture)).resolves.toMatchObject({ ok: true, counts: { pending: pending.length } })
    expect(fixture.repository.operations.get(fixture.accountId)?.pending).toEqual(pending)
  }
})

it('retries the first fetch with longest after a failure, then requests reconnect for a long gap', async () => {
  const fixture = await setup()
  fixture.bank.fetchTransactions.mockRejectedValueOnce(new BankClientError({ code: 'ASPSP_ERROR' }))
  await expect(syncBankAccount(fixture)).resolves.toEqual({ ok: false, code: 'ASPSP_ERROR' })
  await expect(syncBankAccount(fixture)).resolves.toMatchObject({ ok: true })
  expect(fixture.bank.fetchTransactions.mock.calls.map(([query]) => query.strategy)).toEqual(['longest', 'longest'])
  fixture.clock.now.mockReturnValue(new Date('2026-06-15T12:00:00Z'))
  await expect(syncBankAccount(fixture)).resolves.toEqual({ ok: false, code: 'RECONNECT_REQUIRED' })
  expect(fixture.bank.fetchTransactions).toHaveBeenCalledTimes(2)
})

it('refuses overlap, interrupts a stale run, and prevents its late write', async () => {
  const fixture = await setup()
  const history = Promise.withResolvers<BankOperationBatch>()
  fixture.bank.fetchTransactions.mockReturnValueOnce(history.promise)
  const first = syncBankAccount(fixture)
  await expect(syncBankAccount(fixture)).resolves.toEqual({ ok: false, code: 'SYNC_IN_PROGRESS' })
  fixture.clock.now.mockReturnValue(new Date('2026-03-15T12:16:00Z'))
  await expect(syncBankAccount(fixture)).resolves.toMatchObject({ ok: true })
  history.resolve(PENDING)
  await expect(first).resolves.toEqual({ ok: false, code: 'SYNC_INTERRUPTED' })
  expect([...fixture.repository.runs.values()].map(({ status }) => status)).toEqual(['interrupted', 'succeeded'])
  expect(fixture.repository.operations.get(fixture.accountId)?.pending).toEqual([])
})

it('expires a revoked session before subsequent sync attempts', async () => {
  const fixture = await setup()
  fixture.bank.fetchTransactions.mockRejectedValueOnce(new BankClientError({ code: 'REVOKED_SESSION' }))
  await expect(syncBankAccount(fixture)).resolves.toEqual({ ok: false, code: 'REVOKED_SESSION' })
  await expect(syncBankAccount(fixture)).resolves.toEqual({ ok: false, code: 'EXPIRED_SESSION' })
  expect(fixture.bank.fetchTransactions).toHaveBeenCalledTimes(1)
})
