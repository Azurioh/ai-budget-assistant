import { readFile } from 'node:fs/promises'
import { eq, sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { DrizzleAuthorizationRepository } from '@/features/bank-sync/infrastructure/database/drizzle-authorization.repository.server'
import { DrizzleBankDashboardRepository } from '@/features/bank-sync/infrastructure/database/drizzle-bank-dashboard.repository.server'
import { deleteBankData } from '@/features/bank-sync/infrastructure/database/delete-bank-data.server'
import { DrizzleSyncRepository } from '@/features/bank-sync/infrastructure/database/drizzle-sync.repository.server'
import { toOperationRow } from '@/features/bank-sync/infrastructure/database/operation-row.mapper.server'
import { BOOKED_OPERATION, FICTIONAL_ACCOUNT, FICTIONAL_SESSION, makeBankBatch, PENDING_OPERATION } from '@/features/bank-sync/infrastructure/memory/bank-fixtures'
import { instant, NOW, SETTINGS, TODAY } from '@/features/budget/domain/budget-fixtures'
import { DrizzleBudgetRepository } from '@/features/budget/infrastructure/drizzle-budget.repository.server'
import { handleWriteBudget } from '@/features/budget/presentation/server/budget.server'
import { requireTestDatabaseUrl } from '@/shared/config/test-database-config'
import { accounts, authAttempts, connections, syncRuns, transactions } from '@/shared/database/bank-sync-schema.server'
import { accountBalances, budgetMonths, budgetRevisions, fixedCharges, incomes, operationCorrections, savingsAccounts } from '@/shared/database/budget-schema.server'

const SCHEMA = 'budget_row_one_test'
const CONNECTION_ID = 'e2000000-0000-4000-8000-000000000001'
const ACCOUNT_ID = 'e2000000-0000-4000-8000-000000000002'
const RENT_ID = 'e2000000-0000-4000-8000-000000000003'
const TRANSFER_ID = 'e2000000-0000-4000-8000-000000000004'
const CREDIT_ID = 'e2000000-0000-4000-8000-000000000005'
const PENDING_ID = 'e2000000-0000-4000-8000-000000000006'
const CHARGE_ID = 'e2000000-0000-4000-8000-000000000007'
const SEPTEMBER_CHARGE_ID = 'e2000000-0000-4000-8000-000000000008'
const REFERENCE = instant('2026-10-14T11:00:00Z')
const NEXT_SYNC = instant('2026-10-14T12:05:00Z')
const OCTOBER = '2026-10-01'
const SEPTEMBER = '2026-09-01'
const DECEMBER = '2026-12-01'
const RENT_CENTS = 64_000
const INCOME_CENTS = 150_000

const connectionString = requireTestDatabaseUrl()
const admin = new Pool({ connectionString })
const pool = new Pool({ connectionString, options: `--search_path=${SCHEMA}` })
const db = drizzle({ client: pool })
const repository = new DrizzleBudgetRepository(db)
const sync = new DrizzleSyncRepository(db)
const clock = { now: () => NOW, monotonicMs: () => 0 }
const getServices = () => ({ repository, clock })

let beforeMigration: Awaited<ReturnType<typeof readBank>>
let schemaCreated = false

beforeAll(async () => {
  await admin.query(`CREATE SCHEMA "${SCHEMA}"`)
  schemaCreated = true
  await applyMigration('./drizzle/0000_amazing_kree.sql')
  await seedBank()
  beforeMigration = await readBank()
  await applyMigration('./drizzle/0001_reflective_groot.sql')
})

afterAll(async () => {
  await pool.end()
  try {
    if (schemaCreated) {
      await admin.query(`DROP SCHEMA "${SCHEMA}" CASCADE`)
    }
  } finally {
    await admin.end()
  }
})

async function applyMigration(file: string) {
  const migration = await readFile(file, 'utf8')
  // Only schema qualifiers change so both original migrations can run beside the bank suite.
  await pool.query(migration.replaceAll('"public".', `"${SCHEMA}".`))
}

async function seedBank() {
  await db.insert(connections).values({
    id: CONNECTION_ID, sessionId: 'fictional-budget-session', requestedKind: 'professional',
    validUntil: instant('2027-01-01T00:00:00Z'), createdAt: NOW,
  })
  await db.insert(accounts).values({
    id: ACCOUNT_ID, identificationHash: 'fictional-budget-fingerprint', connectionId: CONNECTION_ID,
    uid: 'fictional-current-account', kind: 'professional', lastBookedSyncAt: REFERENCE,
  })
  await db.insert(authAttempts).values({
    stateHash: 'fictional-budget-state', requestedKind: 'professional', createdAt: REFERENCE, expiresAt: NOW,
  })
  await db.insert(syncRuns).values({
    accountId: ACCOUNT_ID, status: 'succeeded', strategy: 'longest', startedAt: REFERENCE, finishedAt: REFERENCE, inserted: 3,
  })
  const effectiveDate = instant(`${TODAY}T00:00:00Z`)
  const bankFields = { ...BOOKED_OPERATION, effectiveDate }
  const bankRows = [
    { ...bankFields, id: RENT_ID, dedupKey: 'fixture-rent', label: 'Fictional rent', amountCents: RENT_CENTS },
    { ...bankFields, id: TRANSFER_ID, dedupKey: 'fixture-transfer', label: 'VIR Projet été', amountCents: 2_500 },
    { ...bankFields, id: CREDIT_ID, dedupKey: 'fixture-income', label: 'Fictional income', amountCents: INCOME_CENTS, direction: 'credit' },
  ] as const
  await db.insert(transactions).values([
    ...bankRows.map(({ id, ...operation }) => ({
      ...toOperationRow({ accountId: ACCOUNT_ID, operation, dedupKey: operation.dedupKey, firstSeenAt: REFERENCE }), id,
    })),
    { ...toOperationRow({
      accountId: ACCOUNT_ID, operation: { ...PENDING_OPERATION, effectiveDate }, dedupKey: undefined, firstSeenAt: REFERENCE,
    }), id: PENDING_ID },
  ])
}

async function readBank() {
  return {
    accounts: await db.select().from(accounts).orderBy(accounts.id),
    attempts: await db.select().from(authAttempts).orderBy(authAttempts.stateHash),
    connections: await db.select().from(connections).orderBy(connections.id),
    runs: await db.select().from(syncRuns).orderBy(syncRuns.id),
    operations: await db.select().from(transactions).orderBy(transactions.id),
  }
}

let nextKey = 0

async function write<T extends { action: string; id?: string }>(command: T) {
  const snapshot = await repository.readMonth({ month: OCTOBER, now: NOW })
  const creates = command.action === 'create-savings-answer'
    || (['save-income', 'save-charge', 'save-savings'].includes(command.action) && command.id === undefined)
  const creationKey = creates ? `e1200000-0000-4000-8000-${String(++nextKey).padStart(12, '0')}` : undefined
  return handleWriteBudget({ data: { command, expected: { month: OCTOBER, revision: snapshot.revision }, creationKey }, getServices })
}

it('keeps every bank row intact when the budget migration is applied', async () => {
  expect(beforeMigration.operations).toHaveLength(4)
  expect(beforeMigration.accounts).toHaveLength(1)
  expect(beforeMigration.attempts).toHaveLength(1)
  expect(beforeMigration.connections).toHaveLength(1)
  expect(beforeMigration.runs).toHaveLength(1)
  expect(await readBank()).toEqual(beforeMigration)
})

it('copies charges once on simultaneous first reads and uses the latest month after a gap', async () => {
  const { settings } = await repository.readMonth({ month: SEPTEMBER, now: NOW })
  expect(settings).toMatchObject({ activity: 'bnc', incomeTaxIncluded: true, plannedSavingsCents: 0 })
  await repository.write(async (tx) => {
    await tx.saveMonth({ ...settings, activity: 'cipav', incomeTaxIncluded: false, plannedSavingsCents: 300 })
    await tx.saveCharge({
      id: SEPTEMBER_CHARGE_ID, month: SEPTEMBER, amountCents: 9_001, name: 'Fictional subscription', day: 31,
      paidOn: '2026-09-30', transactionId: null,
    })
  })
  const current = { month: SETTINGS.month, now: NOW }
  const [first, second] = await Promise.all([repository.readMonth(current), repository.readMonth(current)])
  expect(first).toEqual(second)
  expect(first.settings).toMatchObject({ activity: 'cipav', incomeTaxIncluded: false, plannedSavingsCents: 300 })
  expect(first.charges).toMatchObject([{ month: SETTINGS.month, paidOn: null, transactionId: null, amountCents: 9_001, day: 31 }])
  await repository.write(async (tx) => {
    await tx.saveMonth({ ...first.settings, plannedSavingsCents: 4_000 })
    await tx.saveCharge({
      id: CHARGE_ID, month: SETTINGS.month, amountCents: 100, name: 'Fictional rent', day: 14, paidOn: null, transactionId: null,
    })
  })
  const december = await repository.readMonth({ month: DECEMBER, now: NOW })
  expect(december.settings.plannedSavingsCents).toBe(4_000)
  expect(december.charges.map((row) => row.amountCents)).toEqual([100, 9_001])
  expect(december.charges.every((row) => row.month === DECEMBER && row.paidOn === null && row.transactionId === null)).toBe(true)
})

it('restores a deleted charge with the same id and bank link', async () => {
  const linked = await write({ action: 'link-charge', id: CHARGE_ID, transactionId: RENT_ID })
  expect(linked).toMatchObject({
    ok: true, record: { id: CHARGE_ID, amountCents: RENT_CENTS, paidOn: TODAY, transactionId: RENT_ID },
  })
  const deleted = await write({ action: 'delete-charge', id: CHARGE_ID })
  expect(deleted).toMatchObject({ ok: true, previous: linked.ok ? linked.record : undefined, record: null })
  if (!deleted.ok) {
    throw new TypeError('Expected a deleted charge')
  }
  expect(await db.select().from(fixedCharges).where(eq(fixedCharges.id, CHARGE_ID))).toEqual([])
  await expect(write({ action: 'restore-charge', record: deleted.previous }))
    .resolves.toMatchObject({ ok: true, record: deleted.previous })
})

it('commits a savings account and correction together or rolls both back', async () => {
  const data = { action: 'create-savings-answer', transactionId: TRANSFER_ID, fields: { name: 'Fictional savings', balanceCents: 3_000 } }
  await db.execute(sql`ALTER TABLE operation_corrections ADD CONSTRAINT fixture_reject_savings CHECK (treatment <> 'savings')`)
  try {
    await expect(write(data)).resolves.toEqual({ ok: false, code: 'BUDGET_DATA_UNAVAILABLE' })
    expect(await db.select().from(savingsAccounts)).toEqual([])
    expect(await db.select().from(operationCorrections)).toEqual([])
  } finally {
    await db.execute(sql`ALTER TABLE operation_corrections DROP CONSTRAINT fixture_reject_savings`)
  }
  await expect(write(data)).resolves.toMatchObject({ ok: true, record: { balanceCents: 3_000, balanceUpdatedOn: TODAY } })
  const [savings] = await db.select().from(savingsAccounts)
  expect(savings).toBeDefined()
  expect(await db.select().from(operationCorrections)).toMatchObject([
    { transactionId: TRANSFER_ID, treatment: 'savings', savingsAccountId: savings?.id },
  ])
})

it('replaces pending rows through sync and keeps booked links and answers', async () => {
  const start = await sync.start({ accountId: ACCOUNT_ID, now: NEXT_SYNC, staleBefore: REFERENCE })
  if (!start.ok) {
    throw new TypeError('Expected an acquired fixture sync')
  }
  await sync.succeed({
    run: start.run, now: NEXT_SYNC, batch: makeBankBatch({ booked: [], pending: [PENDING_OPERATION] }),
  })
  const pending = await db.select().from(transactions).where(eq(transactions.status, 'pending'))
  expect(pending).toHaveLength(1)
  expect(pending[0]?.id).not.toBe(PENDING_ID)
  expect(await db.select().from(fixedCharges).where(eq(fixedCharges.id, CHARGE_ID))).toMatchObject([{ transactionId: RENT_ID }])
  expect(await db.select().from(operationCorrections)).toMatchObject([{ transactionId: TRANSFER_ID }])
})

it('returns one durable result for parallel creation retries and refuses different content', async () => {
  const snapshot = await repository.readMonth({ month: OCTOBER, now: NOW })
  const expected = { month: OCTOBER, revision: snapshot.revision }
  const creationKey = 'e2000000-0000-4000-8000-000000000009'
  const fields = {
    source: 'Fictional retry', amountCents: 500, accountKind: 'personal', certainty: 'sure', expectedOn: TODAY, receivedOn: null,
  }
  const data = { expected, creationKey, command: { action: 'save-income', fields } }
  const [first, retry] = await Promise.all([
    handleWriteBudget({ data, getServices }), handleWriteBudget({ data, getServices }),
  ])
  expect(first).toMatchObject({ ok: true, version: { revision: snapshot.revision + 1 } })
  expect(retry).toEqual(first)
  expect(await db.select().from(incomes).where(eq(incomes.source, fields.source))).toHaveLength(1)
  await expect(handleWriteBudget({ data: { ...data, command: { ...data.command, fields: { ...fields, amountCents: 501 } } }, getServices }))
    .resolves.toEqual({ ok: false, code: 'CREATION_KEY_REUSED' })
})

it('preserves a linked income during manual reclassification and during a whole new authorization', async () => {
  const saved = await write({ action: 'save-income', fields: {
    source: 'Fictional protected income', amountCents: 1, accountKind: 'professional',
    certainty: 'probable', expectedOn: TODAY, receivedOn: null,
  } })
  if (!saved.ok || !saved.record || !('id' in saved.record)) {
    throw new TypeError('Expected a saved fixture income')
  }
  const incomeId = saved.record.id
  await expect(write({ action: 'link-income', id: incomeId, transactionId: CREDIT_ID })).resolves.toMatchObject({ ok: true })
  const dashboard = new DrizzleBankDashboardRepository(db)
  const authorization = new DrizzleAuthorizationRepository(db)
  const change = { accountId: ACCOUNT_ID, kind: 'personal' } as const
  await expect(dashboard.correctKind(change)).resolves.toBe('linked-income')
  const session = {
    ...FICTIONAL_SESSION, sessionId: 'fictional-reconnected-budget-session',
    accounts: [
      { ...FICTIONAL_ACCOUNT, kind: 'personal' as const, identificationHash: 'fictional-budget-fingerprint' },
      { ...FICTIONAL_ACCOUNT, identificationHash: 'fictional-second-budget-fingerprint', uid: 'fictional-second-budget-uid' },
    ],
  }
  const connected = await authorization.saveAuthorization({ session, requestedKind: 'personal', now: NOW })
  expect(connected).toHaveLength(2)
  expect(connected).toContainEqual({ accountId: ACCOUNT_ID, connectionId: expect.any(String), kindPreservedForIncome: true })
  expect(await db.select().from(accounts).where(eq(accounts.id, ACCOUNT_ID))).toMatchObject([{ kind: 'professional' }])
  expect(await db.select().from(incomes).where(eq(incomes.id, incomeId))).toMatchObject([{ transactionId: CREDIT_ID }])

  await expect(write({ action: 'unlink-income', id: incomeId })).resolves.toMatchObject({ ok: true })
  await expect(dashboard.correctKind(change)).resolves.toBe('updated')
  await expect(dashboard.correctKind({ accountId: ACCOUNT_ID, kind: 'professional' })).resolves.toBe('updated')
})

it('wipes bank rows and preserves all independent typed amounts and dates', async () => {
  const saved = await write({ action: 'save-income', fields: {
    source: 'Fictional client', amountCents: 1, accountKind: 'professional', certainty: 'probable', expectedOn: TODAY, receivedOn: null,
  } })
  if (!saved.ok || saved.record === null || !('id' in saved.record)) {
    throw new TypeError('Expected a saved fixture income')
  }
  await expect(write({ action: 'link-income', id: saved.record.id, transactionId: CREDIT_ID })).resolves.toMatchObject({
    ok: true, record: { amountCents: INCOME_CENTS, receivedOn: TODAY, expectedOn: TODAY },
  })
  await expect(write({ action: 'save-balance', accountId: ACCOUNT_ID, balanceCents: -1_000, referenceSyncAt: REFERENCE }))
    .resolves.toMatchObject({ ok: true })
  expect(await db.select().from(accountBalances)).toHaveLength(1)
  const months = await db.select().from(budgetMonths).orderBy(budgetMonths.month)
  const savings = await db.select().from(savingsAccounts).orderBy(savingsAccounts.id)
  const chargeRows = await db.select().from(fixedCharges).orderBy(fixedCharges.id)
  const incomeRows = await db.select().from(incomes).orderBy(incomes.id)
  const transferReceipts = sql`${budgetRevisions.creation} ? 'previousCorrection'`
  expect(await db.select().from(budgetRevisions).where(transferReceipts)).toHaveLength(1)
  await expect(deleteBankData(db)).resolves.toBe('wiped')
  expect(await db.select().from(budgetRevisions).where(transferReceipts)).toHaveLength(0)
  expect(await readBank()).toEqual({ accounts: [], attempts: [], connections: [], operations: [], runs: [] })
  expect(await db.select().from(accountBalances)).toEqual([])
  expect(await db.select().from(operationCorrections)).toEqual([])
  expect(await db.select().from(budgetMonths).orderBy(budgetMonths.month)).toEqual(months)
  expect(await db.select().from(savingsAccounts).orderBy(savingsAccounts.id)).toEqual(savings)
  expect(await db.select().from(fixedCharges).orderBy(fixedCharges.id))
    .toEqual(chargeRows.map((row) => ({ ...row, transactionId: null })))
  expect(await db.select().from(incomes).orderBy(incomes.id)).toEqual(incomeRows.map((row) => ({ ...row, transactionId: null })))
})
