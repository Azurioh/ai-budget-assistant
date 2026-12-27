import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { afterAll, beforeAll, expect, it } from 'vitest'
import type { SyncStart } from '@/features/bank-sync/application/ports/sync.repository'
import { deduplicateBooked, prepareBookedOperation } from '@/features/bank-sync/domain/deduplicate-booked.server'
import { accounts, authAttempts, syncRuns, transactions } from '@/features/bank-sync/infrastructure/database/bank-sync-schema.server'
import { DrizzleAuthorizationRepository } from '@/features/bank-sync/infrastructure/database/drizzle-authorization.repository.server'
import { DrizzleBankDashboardRepository } from '@/features/bank-sync/infrastructure/database/drizzle-bank-dashboard.repository.server'
import { DrizzleSyncRepository } from '@/features/bank-sync/infrastructure/database/drizzle-sync.repository.server'
import { toOperationRow } from '@/features/bank-sync/infrastructure/database/operation-row.mapper.server'
import { authorizationStateProvider } from '@/features/bank-sync/infrastructure/di/authorization-state.server'
import {
  BOOKED_OPERATION, FICTIONAL_ACCOUNT, FICTIONAL_SESSION, makeBankBatch, PENDING_OPERATION, SYNC_DATE,
} from '@/features/bank-sync/infrastructure/memory/bank-fixtures'
import { requireTestDatabaseUrl } from '@/shared/config/test-database-config'
import { createPostgresPool } from '@/shared/database/postgres-pool.server'

const dbPool = createPostgresPool(requireTestDatabaseUrl())
const db = drizzle({ client: dbPool })
const authorization = new DrizzleAuthorizationRepository(db)
const sync = new DrizzleSyncRepository(db)
const STALE_BEFORE = new Date('2026-03-15T11:45:00Z')
const STATE_EXPIRY = new Date('2026-03-15T12:30:00Z')
const UNIQUE_VIOLATION = { cause: { code: '23505' } }
const BOOKED = makeBankBatch({ booked: [BOOKED_OPERATION], pending: [] })

beforeAll(() => migrate(db, { migrationsFolder: './drizzle' }))
afterAll(() => dbPool.end())

async function createAccount() {
  const access = { ...FICTIONAL_ACCOUNT, identificationHash: randomUUID() }
  const session = { ...FICTIONAL_SESSION, accounts: [access] }
  const [account] = await authorization.saveAuthorization({ session, requestedKind: 'personal', now: SYNC_DATE })
  expect(account).toBeDefined()
  return { accountId: account?.accountId ?? '', connectionId: account?.connectionId ?? '', access, session }
}

function requireRun(result: SyncStart) {
  expect(result).toMatchObject({ ok: true })
  if (!result.ok) {
    throw new TypeError('Expected an acquired sync run')
  }
  return result.run
}

it('migrates the database, makes callback states unique, and consumes each state once', async () => {
  const stateHash = authorizationStateProvider.digest(authorizationStateProvider.generate())
  const attempt = { stateHash, requestedKind: 'professional', createdAt: SYNC_DATE, expiresAt: STATE_EXPIRY } as const
  await authorization.createAttempt(attempt)
  await expect(db.insert(authAttempts).values(attempt)).rejects.toMatchObject(UNIQUE_VIOLATION)
  const input = { stateHash, now: SYNC_DATE }
  const consumed = await Promise.all([authorization.consumeAttempt(input), authorization.consumeAttempt(input)])
  expect(consumed).toEqual(expect.arrayContaining(['professional', null]))
  await expect(authorization.consumeAttempt(input)).resolves.toBeNull()
})

it('enforces unique account fingerprints, booked keys and running ownership in PostgreSQL', async () => {
  const { accountId, access, connectionId } = await createAccount()
  await expect(db.insert(accounts).values({
    identificationHash: access.identificationHash, connectionId, uid: access.uid, kind: 'personal',
  })).rejects.toMatchObject(UNIQUE_VIOLATION)
  const start = { accountId, now: SYNC_DATE, staleBefore: STALE_BEFORE }
  const result = await Promise.all([sync.start(start), sync.start(start)])
  const winner = result.find((candidate) => candidate.ok)
  expect(winner).toBeDefined()
  expect(result).toContainEqual({ ok: false, code: 'SYNC_IN_PROGRESS' })
  if (!winner) {
    throw new TypeError('Expected one concurrent sync to win')
  }
  await expect(db.insert(syncRuns).values({
    accountId, status: 'running', strategy: 'longest', startedAt: SYNC_DATE,
  })).rejects.toMatchObject(UNIQUE_VIOLATION)
  await expect(sync.succeed({ run: winner.run, now: SYNC_DATE, batch: BOOKED })).resolves.toMatchObject({ inserted: 1 })
  const duplicate = toOperationRow({
    accountId, operation: BOOKED_OPERATION, dedupKey: BOOKED_OPERATION.dedupKey, firstSeenAt: SYNC_DATE,
  })
  await expect(db.insert(transactions).values(duplicate)).rejects.toMatchObject(UNIQUE_VIOLATION)
})

it('stores ranked keys from the real generator and treats reordered and overlapping fetches as known', async () => {
  const { accountId } = await createAccount()
  const start = { accountId, now: SYNC_DATE, staleBefore: STALE_BEFORE }
  const referenceFree = { ...BOOKED_OPERATION, entryReference: null }
  const first = { ...BOOKED_OPERATION, entryReference: 'reused', counterparty: 'Coffee shop' }
  const second = { ...first, counterparty: 'Bookshop' }
  const full = [referenceFree, first, second, first]
  const fetches = [
    { rows: full, inserted: 4, alreadyKnown: 0 },
    { rows: full.toReversed(), inserted: 0, alreadyKnown: 4 },
    { rows: [second, first, first], inserted: 0, alreadyKnown: 3 },
  ]
  for (const { rows, inserted, alreadyKnown } of fetches) {
    const booked = deduplicateBooked(rows.map(prepareBookedOperation)).operations
    const run = requireRun(await sync.start(start))
    await expect(sync.succeed({ run, now: SYNC_DATE, batch: makeBankBatch({ booked, pending: [] }) }))
      .resolves.toMatchObject({ inserted, alreadyKnown })
  }
  await expect(db.select().from(transactions).where(eq(transactions.accountId, accountId))).resolves.toHaveLength(4)
})

it('rolls back a partial write and replaces pending rows on a successful retry', async () => {
  const { accountId } = await createAccount()
  const start = { accountId, now: SYNC_DATE, staleBefore: STALE_BEFORE }
  const initial = requireRun(await sync.start(start))
  await expect(sync.succeed({
    run: initial, now: SYNC_DATE, batch: makeBankBatch({ booked: [], pending: [PENDING_OPERATION] }),
  })).resolves.toMatchObject({ inserted: 0, pending: 1 })
  const pending = await db.select().from(transactions).where(eq(transactions.accountId, accountId))
  expect(pending).toHaveLength(1)
  expect(pending[0]?.status).toBe('pending')

  const failed = requireRun(await sync.start(start))
  const batch = makeBankBatch({ booked: [BOOKED_OPERATION], pending: [{ ...PENDING_OPERATION, amountCents: -1 }] })
  await expect(sync.succeed({ run: failed, now: SYNC_DATE, batch })).rejects.toMatchObject({ code: 'DATABASE_ERROR' })
  await expect(db.select().from(transactions).where(eq(transactions.accountId, accountId))).resolves.toEqual(pending)
  await expect(db.select({ status: syncRuns.status }).from(syncRuns).where(eq(syncRuns.id, failed.id)))
    .resolves.toEqual([{ status: 'running' }])
  await sync.fail({ run: failed, now: SYNC_DATE, code: 'DATABASE_ERROR' })
  const retry = requireRun(await sync.start(start))
  await expect(sync.succeed({ run: retry, now: SYNC_DATE, batch: BOOKED })).resolves.toMatchObject({ inserted: 1, pending: 0 })
  await expect(db.select({ status: transactions.status }).from(transactions).where(eq(transactions.accountId, accountId)))
    .resolves.toEqual([{ status: 'booked' }])
})

it('preserves the corrected kind and booked rows on reconnect with a new bank UID', async () => {
  const { accountId, connectionId, access, session } = await createAccount()
  const start = { accountId, now: SYNC_DATE, staleBefore: STALE_BEFORE }
  const initial = requireRun(await sync.start(start))
  await expect(sync.succeed({ run: initial, now: SYNC_DATE, batch: BOOKED })).resolves.toMatchObject({ inserted: 1 })
  const dashboardRepository = new DrizzleBankDashboardRepository(db)
  await expect(dashboardRepository.correctKind({ accountId, kind: 'professional' })).resolves.toBe(true)
  const uid = 'e3333333-3333-4333-8333-333333333333'
  const reconnected = await authorization.saveAuthorization({
    session: { ...session, accounts: [{ ...access, uid, kind: 'personal' }] },
    requestedKind: 'personal',
    now: SYNC_DATE,
  })
  expect(reconnected).toEqual([{ accountId, connectionId: expect.any(String) }])
  expect(reconnected[0]?.connectionId).not.toBe(connectionId)
  await expect(db.select({ uid: accounts.uid, kind: accounts.kind }).from(accounts)
    .where(eq(accounts.identificationHash, access.identificationHash))).resolves.toEqual([{ uid, kind: 'professional' }])
  const retry = requireRun(await sync.start(start))
  expect(retry).toMatchObject({ uid, strategy: 'longest' })
  await expect(sync.succeed({ run: retry, now: SYNC_DATE, batch: BOOKED })).resolves.toMatchObject({ inserted: 0, alreadyKnown: 1 })
})

it('projects account observations and filters a stable, newest-first 50-row page', async () => {
  const repository = new DrizzleBankDashboardRepository(db)
  const { accountId } = await createAccount()
  const { accountId: pendingOnlyId } = await createAccount()
  const start = { accountId, now: SYNC_DATE, staleBefore: STALE_BEFORE }
  const bankReference = 'fictional-reused-reference'
  const booked = Array.from({ length: 51 }, (_, index) => {
    const effectiveDate = new Date(Date.UTC(2026, 0, index + 1))
    return {
      ...BOOKED_OPERATION, effectiveDate,
      dedupKey: `fictional-key-${index}`,
      bankCode: index === 0 ? 'PMNT-CCRD-POSD' : null,
      label: index <= 1 ? 'Payment CB' : null,
      entryReference: index <= 1 ? bankReference : null,
    }
  })
  await sync.succeed({
    run: requireRun(await sync.start(start)), now: SYNC_DATE,
    batch: { ...makeBankBatch({ booked, pending: [] }), ignoredByStatus: { SCHD: 1, CNCL: 2, RJCT: 0, OTHR: 0 } },
  })
  await sync.succeed({
    run: requireRun(await sync.start({ ...start, accountId: pendingOnlyId })), now: SYNC_DATE,
    batch: makeBankBatch({ booked: [], pending: [PENDING_OPERATION] }),
  })

  const pageOne = await repository.read({ query: { account: accountId, page: 1 }, now: SYNC_DATE, staleBefore: STALE_BEFORE })
  expect(pageOne).toMatchObject({ page: 1, pageCount: 2 })
  expect(pageOne.transactions).toHaveLength(50)
  expect(pageOne.transactions[0]?.effectiveDate).toEqual(new Date('2026-02-20'))
  expect(pageOne.transactions.every((row) => row.accountId === accountId)).toBe(true)
  expect(pageOne.accounts).toEqual(expect.arrayContaining([
    expect.objectContaining({
      id: accountId,
      observations: {
        oldestBookedDate: new Date('2026-01-01'), newestBookedDate: new Date('2026-02-20'), historyDays: 50,
        booked: 51, pending: 0, withLabel: 2, withCounterparty: 0, withReference: 2,
        repeatedReferences: 1, cardByCode: 1, cardByLabel: 1,
      },
      lastRun: expect.objectContaining({ status: 'succeeded', inserted: 51 }),
      ignoredByStatus: { SCHD: 1, CNCL: 2, RJCT: 0, OTHR: 0 },
    }),
    expect.objectContaining({
      id: pendingOnlyId,
      observations: expect.objectContaining({ oldestBookedDate: null, newestBookedDate: null, historyDays: null, booked: 0, pending: 1 }),
    }),
  ]))
  const pageTwo = await repository.read({ query: { account: accountId, page: 2 }, now: SYNC_DATE, staleBefore: STALE_BEFORE })
  expect(pageTwo.transactions).toHaveLength(1)
  expect(pageTwo.transactions[0]?.effectiveDate).toEqual(new Date('2026-01-01'))
})
