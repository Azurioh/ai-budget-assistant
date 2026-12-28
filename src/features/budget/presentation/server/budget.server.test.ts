import { describe, expect, it, vi } from 'vitest'
import { CHARGE, CREDIT, DEBIT, instant, NOW, SAVINGS, SETTINGS, TODAY } from '@/features/budget/domain/budget-fixtures'
import type { BudgetOperation } from '@/features/budget/domain/budget-records'
import { InMemoryBudgetRepository } from '@/features/budget/infrastructure/in-memory-budget.repository'
import { handleReadBudget, handleWriteBudget } from '@/features/budget/presentation/server/budget.server'
import { databaseOperation } from '@/shared/database/database-operation.server'

const CHARGE_ID = 'e1000000-0000-4000-8000-000000000001'
const SAVINGS_ID = 'e1000000-0000-4000-8000-000000000002'
const OPERATION_ID = 'e1000000-0000-4000-8000-000000000003'
const ACCOUNT_ID = 'e1000000-0000-4000-8000-000000000004'
const OTHER_ACCOUNT = 'e1000000-0000-4000-8000-000000000005'
const INCOME_ID = 'e1000000-0000-4000-8000-000000000006'
const RECENT = instant('2026-10-14T11:55:00Z')
const REFERENCE = instant('2026-10-14T11:52:00Z')
const ANOTHER_REFERENCE = instant('2026-10-14T11:50:00Z')
const FAILED_REFERENCE = instant('2026-10-14T11:53:00Z')
const INCOME = {
  source: 'Mission', amountCents: 500, accountKind: 'professional', certainty: 'sure', expectedOn: TODAY, receivedOn: null,
} as const
const BALANCE = { action: 'save-balance', accountId: ACCOUNT_ID, balanceCents: -1_000, referenceSyncAt: REFERENCE }
const SAVINGS_SAVE = { action: 'save-savings', fields: { name: 'Projet', balanceCents: 0 } }
const CHARGE_LINK = { action: 'link-charge', id: CHARGE_ID, transactionId: OPERATION_ID }

function setup(seed: ConstructorParameters<typeof InMemoryBudgetRepository>[0] = {}) {
  const repository = new InMemoryBudgetRepository({
    months: [SETTINGS],
    incomes: [{ ...INCOME, id: INCOME_ID, transactionId: null, createdAt: NOW }],
    charges: [{ ...CHARGE, id: CHARGE_ID }],
    savings: [{ ...SAVINGS, id: SAVINGS_ID }],
    accounts: [{ id: ACCOUNT_ID, kind: 'personal', lastBookedSyncAt: RECENT }],
    runs: [
      { accountId: ACCOUNT_ID, finishedAt: RECENT, successful: true },
      { accountId: ACCOUNT_ID, finishedAt: REFERENCE, successful: true },
      { accountId: ACCOUNT_ID, finishedAt: FAILED_REFERENCE, successful: false },
      { accountId: OTHER_ACCOUNT, finishedAt: ANOTHER_REFERENCE, successful: true },
    ],
    ...seed,
  })
  const clock = { now: () => NOW, monotonicMs: () => 0 }
  const getServices = () => ({ repository, clock })
  let revision = 0
  let nextKey = 0
  const write = async <T extends { action: string; id?: string }>(command: T) => {
    const creates = command.action === 'create-savings-answer'
      || (['save-income', 'save-charge', 'save-savings'].includes(command.action) && command.id === undefined)
    const creationKey = creates ? `e1100000-0000-4000-8000-${String(++nextKey).padStart(12, '0')}` : undefined
    const result = await handleWriteBudget({ data: { command, expected: { month: SETTINGS.month, revision }, creationKey }, getServices })
    if (result.ok) {
      revision = result.version.revision
    }
    return result
  }
  const read = () => repository.readMonth({ month: SETTINGS.month, now: NOW })
  return { write, read, repository, getServices }
}

describe('budget input boundary', () => {
  it.each([
    { ...INCOME, amountCents: 0 }, { ...INCOME, amountCents: -1 }, { ...INCOME, amountCents: 10.1 },
    { ...INCOME, amountCents: 1_000_000_001 }, { ...INCOME, amountCents: '1' },
    { ...INCOME, source: '' }, { ...INCOME, source: ' ' }, { ...INCOME, source: 'a'.repeat(121) },
    { ...INCOME, source: 'a\0b' }, { ...INCOME, expectedOn: '2026-02-29' }, { ...INCOME, expectedOn: '0000-01-01' },
    { ...INCOME, receivedOn: '2026-04-31' }, { ...INCOME, accountKind: 'external' }, { ...INCOME, certainty: 'unknown' },
    { ...INCOME, certainty: 'probable', receivedOn: TODAY }, { ...INCOME, amountEuros: 10 },
  ])('refuses malformed income fields without starting a write', async (fields) => {
    const { write, repository } = setup()
    const begin = vi.spyOn(repository, 'write')
    await expect(write({ action: 'save-income', fields })).resolves.toEqual({ ok: false, code: 'INVALID_INPUT' })
    expect(begin).not.toHaveBeenCalled()
  })

  it('accepts boundary values and refuses unknown activity, treatment and out-of-range balances', async () => {
    const { write } = setup()
    await expect(write({ action: 'save-income', fields: { ...INCOME, amountCents: 1, source: 'a' } }))
      .resolves.toMatchObject({ ok: true, record: { amountCents: 1 } })
    await expect(write({ action: 'save-income', fields: {
      ...INCOME, amountCents: 1_000_000_000, source: 'z'.repeat(120), expectedOn: TODAY,
    } })).resolves.toMatchObject({ ok: true, record: { amountCents: 1_000_000_000 } })
    await expect(write(SAVINGS_SAVE)).resolves.toMatchObject({ ok: true, record: { balanceCents: 0 } })
    await expect(write({ ...SAVINGS_SAVE, fields: { name: 'Réserve', balanceCents: -1 } }))
      .resolves.toEqual({ ok: false, code: 'INVALID_INPUT' })
    await expect(write({ ...BALANCE, balanceCents: -1_000_000_001 })).resolves.toEqual({ ok: false, code: 'INVALID_INPUT' })
    await expect(write({ ...BALANCE, referenceSyncAt: '2026-02-30T12:00:00Z' })).resolves.toEqual({ ok: false, code: 'INVALID_INPUT' })
    const settings = { action: 'save-settings', activity: 'bnc', incomeTaxIncluded: false, plannedSavingsCents: 0 }
    await expect(write(settings)).resolves.toMatchObject({ ok: true, record: { plannedSavingsCents: 0 } })
    await expect(write({ ...settings, activity: 'unknown' })).resolves.toEqual({ ok: false, code: 'INVALID_INPUT' })
    await expect(write({ action: 'correct-operation', transactionId: OPERATION_ID, correction: {
      treatment: 'unknown', savingsAccountId: null,
    } })).resolves.toEqual({ ok: false, code: 'INVALID_INPUT' })
    await expect(write({ action: 'save-charge', fields: { name: 'Loyer', amountCents: 1, day: 32, paidOn: null } }))
      .resolves.toEqual({ ok: false, code: 'INVALID_INPUT' })
  })

  const cases: { code: string; fields?: Partial<BudgetOperation> }[] = [
    { code: 'OPERATION_NOT_FOUND' },
    { code: 'OPERATION_PENDING', fields: { status: 'pending' } },
    { code: 'OPERATION_NON_EUR', fields: { currency: 'USD' } },
    { code: 'OPERATION_WRONG_DIRECTION', fields: { direction: 'credit' } },
    { code: 'OPERATION_ALREADY_LINKED', fields: { linked: true } },
    { code: 'OPERATION_CONTRIBUTION_PAYMENT', fields: { label: 'VIR URSSAF' } },
    { code: 'OPERATION_OUTSIDE_WINDOW', fields: { effectiveOn: '2026-09-20' } },
    { code: 'AMOUNT_OUT_OF_RANGE', fields: { amountCents: 1_000_000_001 } },
  ]
  it.each(cases)('refuses a charge link with $code and preserves the store', async ({ code, fields }) => {
    const operations = fields === undefined ? [] : [{ ...DEBIT, ...fields, id: OPERATION_ID }]
    const { write, read } = setup({ operations })
    const before = await read()
    await expect(write(CHARGE_LINK)).resolves.toEqual({ ok: false, code })
    expect(await read()).toEqual(before)
  })

  it('locks bank data after linking and requires the account kind on an income link', async () => {
    const { write } = setup({ operations: [
      { ...DEBIT, id: OPERATION_ID, label: 'VIR URSSAF' },
      { ...CREDIT, id: OTHER_ACCOUNT, accountKind: 'personal' },
      { ...CREDIT, id: ACCOUNT_ID },
    ] })
    const correction = { action: 'correct-operation', transactionId: OPERATION_ID, correction: { treatment: 'spending', savingsAccountId: null } }
    await expect(write(correction)).resolves.toMatchObject({ ok: true })
    await expect(write(CHARGE_LINK)).resolves.toMatchObject({
      ok: true, record: { amountCents: DEBIT.amountCents, paidOn: TODAY, transactionId: OPERATION_ID },
    })
    await expect(write(correction)).resolves.toEqual({ ok: false, code: 'OPERATION_LINKED' })
    await expect(write({ action: 'save-charge', id: CHARGE_ID, fields: { name: CHARGE.name, amountCents: 1, day: 14, paidOn: TODAY } }))
      .resolves.toEqual({ ok: false, code: 'LINK_LOCKED' })
    const linkIncome = { action: 'link-income', id: INCOME_ID, transactionId: OTHER_ACCOUNT }
    await expect(write(linkIncome)).resolves.toEqual({ ok: false, code: 'OPERATION_WRONG_ACCOUNT' })
    await expect(write({ ...linkIncome, transactionId: ACCOUNT_ID })).resolves.toMatchObject({
      ok: true, record: { amountCents: CREDIT.amountCents, receivedOn: TODAY, certainty: 'sure' }, contributionDeltaCents: 1_277,
    })
  })

  it('rejects unknown and deleted savings accounts and saves and removes a valid answer', async () => {
    const { write, read } = setup({ operations: [{ ...DEBIT, id: OPERATION_ID }] })
    const correction = { action: 'correct-operation', transactionId: OPERATION_ID, correction: {
      treatment: 'savings', savingsAccountId: SAVINGS_ID,
    } }
    await expect(write({ ...correction, correction: { ...correction.correction, savingsAccountId: OTHER_ACCOUNT } }))
      .resolves.toEqual({ ok: false, code: 'SAVINGS_ACCOUNT_NOT_FOUND' })
    await expect(write(correction)).resolves.toMatchObject({ ok: true, record: { savingsAccountId: SAVINGS_ID } })
    await expect(write({ ...correction, correction: null })).resolves.toMatchObject({ ok: true, record: null })
    await expect(write({ action: 'delete-savings', id: SAVINGS_ID })).resolves.toMatchObject({ ok: true })
    const before = await read()
    await expect(write(correction)).resolves.toEqual({ ok: false, code: 'SAVINGS_ACCOUNT_NOT_FOUND' })
    expect(await read()).toEqual(before)
  })

  it('uses the successful reference from the dialog even when another sync has since finished', async () => {
    const { write, getServices, read } = setup({ operations: [
      { ...DEBIT, accountId: ACCOUNT_ID, firstSeenAt: RECENT },
    ] })
    const before = await read()
    for (const referenceSyncAt of [ANOTHER_REFERENCE, FAILED_REFERENCE, instant('2026-10-14T11:51:00Z')]) {
      await expect(write({ ...BALANCE, referenceSyncAt })).resolves.toEqual({ ok: false, code: 'SYNC_REFERENCE_INVALID' })
    }
    expect(await read()).toEqual(before)
    await expect(write(BALANCE)).resolves.toMatchObject({ ok: true, record: { balanceCents: -1_000, typedAt: NOW, referenceSyncAt: REFERENCE } })
    await expect(handleReadBudget(getServices)).resolves.toMatchObject({ ok: true, budget: {
      currentAccounts: [{ needsBalanceSync: false, balance: { displayedCents: -5_560, toCheck: [{ applied: true }] } }],
    } })
  })

  it('counts booked unanswered transfers as questions and spending and saves each answer', async () => {
    const { write, getServices } = setup({ operations: [{ ...DEBIT, id: OPERATION_ID, label: 'VIR SEPA' }] })
    await expect(handleReadBudget(getServices)).resolves.toMatchObject({
      ok: true, budget: { questionCount: 1, calculation: { spendingCents: DEBIT.amountCents } },
    })
    await expect(write({ action: 'correct-operation', transactionId: OPERATION_ID, correction: {
      treatment: 'spending', savingsAccountId: null,
    } })).resolves.toMatchObject({ ok: true })
    await expect(handleReadBudget(getServices)).resolves.toMatchObject({
      ok: true, budget: { questionCount: 0, calculation: { spendingCents: DEBIT.amountCents } },
    })
    await expect(write({ action: 'correct-operation', transactionId: OPERATION_ID, correction: {
      treatment: 'own-account', savingsAccountId: null,
    } })).resolves.toMatchObject({ ok: true })
    await expect(handleReadBudget(getServices)).resolves.toMatchObject({
      ok: true, budget: { questionCount: 0, calculation: { spendingCents: 0 } },
    })
    await expect(write({ action: 'create-savings-answer', transactionId: OPERATION_ID, fields: { name: 'Projet', balanceCents: 0 } }))
      .resolves.toMatchObject({ ok: true, previousCorrection: { treatment: 'own-account' }, record: { name: 'Projet', balanceCents: 0 } })
    await expect(handleReadBudget(getServices)).resolves.toMatchObject({
      ok: true, budget: { questionCount: 0, calculation: { spendingCents: 0, movedSavingsCents: DEBIT.amountCents } },
    })
  })

  it('redacts data from a database error, the log and the response', async () => {
    const secretLabel = 'Fictional private transfer description'
    const { write, repository } = setup()
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined)
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    vi.spyOn(repository, 'write').mockImplementation(() => databaseOperation<never>(() =>
      Promise.reject(new TypeError(`Failed query: ${secretLabel} / fictional cents 12349`))))
    try {
      const result = await write({ action: 'save-income', fields: { ...INCOME, source: secretLabel, amountCents: 12_349 } })
      expect(result).toEqual({ ok: false, code: 'BUDGET_DATA_UNAVAILABLE' })
      expect(info).toHaveBeenCalledExactlyOnceWith('{"event":"budget_write_failed","errorCode":"BUDGET_DATA_UNAVAILABLE"}')
      const outputs = JSON.stringify([result, info.mock.calls, error.mock.calls, warn.mock.calls])
      expect(outputs).not.toContain(secretLabel)
      expect(outputs).not.toContain('12349')
    } finally {
      info.mockRestore()
      error.mockRestore()
      warn.mockRestore()
    }
  })
})

describe('write isolation', () => {
  it('refuses a stale settings patch and stale undo after a later edit', async () => {
    const { getServices } = setup()
    const apply = (command: unknown, revision: number, month = SETTINGS.month, creationKey?: string) =>
      handleWriteBudget({ data: { command, expected: { month, revision }, creationKey }, getServices })
    await expect(apply({ action: 'save-settings', plannedSavingsCents: 500 }, 0)).resolves.toMatchObject({ ok: true })
    await expect(apply({ action: 'save-settings', activity: 'sales' }, 0)).resolves.toEqual({ ok: false, code: 'STALE_BUDGET' })
    await expect(apply({ action: 'save-settings', activity: 'sales' }, 1, '2026-09-01')).resolves.toEqual({ ok: false, code: 'STALE_BUDGET' })
    await expect(apply({ action: 'save-settings', activity: 'sales' }, 1))
      .resolves.toMatchObject({ ok: true, record: { plannedSavingsCents: 500, activity: 'sales' } })
    const created = await apply({ action: 'save-income', fields: INCOME }, 2, SETTINGS.month, INCOME_ID)
    if (!created.ok || !created.record || !('source' in created.record)) {
      expect.unreachable('Failed to create income')
    }
    await expect(apply({ action: 'save-income', id: created.record.id, fields: { ...INCOME, amountCents: 800 } }, 3))
      .resolves.toMatchObject({ ok: true })
    await expect(apply({ action: 'delete-income', id: created.record.id }, 3)).resolves.toEqual({ ok: false, code: 'STALE_BUDGET' })
    await expect(apply({ action: 'restore-income', record: created.record }, 3)).resolves.toEqual({ ok: false, code: 'STALE_BUDGET' })
  })

  it.each([
    [{ action: 'save-income', fields: INCOME }, { source: 'Autre mission' }],
    [{ action: 'save-charge', fields: { name: 'Loyer', amountCents: 500, day: 14, paidOn: null } }, { amountCents: 800 }],
    [SAVINGS_SAVE, { balanceCents: 500 }],
    [{ ...SAVINGS_SAVE, action: 'create-savings-answer', transactionId: OPERATION_ID }, { balanceCents: 500 }],
  ])('replays the original result for a retried $action without another write', async (command, patch) => {
    const { getServices, read } = setup({ operations: [{ ...DEBIT, id: OPERATION_ID }] })
    const apply = (input: unknown) => handleWriteBudget({
      data: { command: input, expected: { month: SETTINGS.month, revision: 0 }, creationKey: OTHER_ACCOUNT }, getServices,
    })
    const first = await apply(command)
    expect(first).toMatchObject({ ok: true })
    const after = await read()
    await expect(apply(command)).resolves.toEqual(first)
    await expect(apply({ ...command, fields: { ...command.fields, ...patch } }))
      .resolves.toEqual({ ok: false, code: 'CREATION_KEY_REUSED' })
    expect(await read()).toEqual(after)
  })

  it('keeps ordinary income edits in the current month and allows a verified carry inverse', async () => {
    const old = { ...INCOME, id: INCOME_ID, expectedOn: '2026-09-20', transactionId: null, createdAt: NOW }
    const { getServices } = setup({ incomes: [old] })
    const apply = (command: unknown, revision: number) =>
      handleWriteBudget({ data: { command, expected: { month: SETTINGS.month, revision } }, getServices })
    await expect(apply({ action: 'save-income', id: INCOME_ID, fields: INCOME }, 0))
      .resolves.toEqual({ ok: false, code: 'INCOME_OUTSIDE_MONTH' })
    await expect(apply({ action: 'report-income', id: INCOME_ID }, 0))
      .resolves.toMatchObject({ ok: true, record: { expectedOn: TODAY } })
    await expect(apply({ action: 'save-income', id: INCOME_ID, fields: { ...INCOME, expectedOn: old.expectedOn } }, 1))
      .resolves.toEqual({ ok: false, code: 'INCOME_OUTSIDE_MONTH' })
    await expect(apply({ action: 'restore-income', record: old }, 1))
      .resolves.toEqual({ ok: false, code: 'INCOME_OUTSIDE_MONTH' })
    await expect(apply({ action: 'undo-report-income', id: INCOME_ID }, 1)).resolves.toMatchObject({ ok: true, record: old })
  })
})

describe('review regressions', () => {
  it('keeps a future debit hold when the bank replaces it with a booked debit', async () => {
    const snapshots = []
    for (const status of ['pending', 'booked'] as const) {
      const { getServices } = setup({ charges: [], incomes: [{ ...INCOME, id: INCOME_ID, amountCents: 150_000, transactionId: null, createdAt: NOW }], operations: [
        { ...DEBIT, id: OPERATION_ID, effectiveOn: '2026-10-15', status, amountCents: 5_000 },
        { ...DEBIT, id: OTHER_ACCOUNT, effectiveOn: '2026-11-01', status, amountCents: 8_000 },
      ] })
      const result = await handleReadBudget(getServices)
      if (!result.ok) {
        expect.unreachable('Budget read failed')
      }
      expect(result.budget.operations.map(({ id }) => id)).toEqual([OPERATION_ID])
      expect(result.budget.linkable).toEqual([])
      expect(result.budget.calculation.spendingCents).toBe(5_000)
      expect(result.budget.calculation.curve?.[14]).toMatchObject({ day: 14, spendingCents: 5_000 })
      expect(result.budget.calculation.curve?.[15]).toMatchObject({ day: 15, spendingCents: 0 })
      snapshots.push(result.budget.calculation.remainingCents)
    }
    expect(snapshots[0]).toBe(snapshots[1])
  })

  it('refuses future receipt dates on save and restore while accepting Paris today', async () => {
    const { write, read } = setup()
    const before = await read()
    const fields = { ...INCOME, receivedOn: '2026-10-15' }
    await expect(write({ action: 'save-income', id: INCOME_ID, fields })).resolves.toMatchObject({ ok: false })
    await expect(write({ action: 'restore-income', record: {
      ...fields, id: INCOME_ID, transactionId: null, createdAt: NOW,
    } })).resolves.toMatchObject({ ok: false })
    expect(await read()).toEqual(before)
    await expect(write({ action: 'save-income', id: INCOME_ID, fields: { ...fields, receivedOn: TODAY } }))
      .resolves.toMatchObject({ ok: true })
  })

  it.each(['existing', 'new'])('undoes a %s answer to the exact prior deleted savings account', async (kind) => {
    const { write, read } = setup({ operations: [{ ...DEBIT, id: OPERATION_ID }] })
    const answer = { action: 'correct-operation', transactionId: OPERATION_ID, correction: {
      treatment: 'savings', savingsAccountId: SAVINGS_ID,
    } }
    await expect(write(answer)).resolves.toMatchObject({ ok: true })
    await expect(write({ action: 'delete-savings', id: SAVINGS_ID })).resolves.toMatchObject({ ok: true })
    const earlier = (await read()).corrections[0]
    const change = kind === 'new'
      ? { action: 'create-savings-answer', transactionId: OPERATION_ID, fields: { name: 'Projet neuf', balanceCents: 0 } }
      : { ...answer, correction: { treatment: 'spending', savingsAccountId: null } }
    const result = await write(change)
    if (!result.ok || !result.record) {
      expect.unreachable('Cannot change treatment')
    }
    const inverse = kind === 'new' && 'id' in result.record
      ? { action: 'undo-savings-answer', transactionId: OPERATION_ID, savingsId: result.record.id, previous: earlier }
      : { action: 'restore-correction', record: earlier }
    const forged = { ...earlier, answeredAt: instant('2026-10-13T10:00:00Z') }
    await expect(write(kind === 'new' ? { ...inverse, previous: forged } : { ...inverse, record: forged }))
      .resolves.toMatchObject({ ok: false })
    await expect(write(inverse)).resolves.toMatchObject({ ok: true })
    expect((await read()).corrections).toEqual([earlier])
    await expect(write(answer)).resolves.toEqual({ ok: false, code: 'SAVINGS_ACCOUNT_NOT_FOUND' })
  })
})

it('unlinks only the selected account’s historical income at the reviewed revision', async () => {
  const historical = {
    ...INCOME, id: INCOME_ID, transactionId: OPERATION_ID, createdAt: NOW,
    expectedOn: '2026-08-03', receivedOn: '2026-08-04',
  }
  const { getServices, write } = setup({
    incomes: [historical],
    operations: [{ ...CREDIT, id: OPERATION_ID, accountId: ACCOUNT_ID }],
  })
  const command = { action: 'unlink-historical-income', id: INCOME_ID, transactionId: OPERATION_ID, accountId: ACCOUNT_ID }
  const visible = await handleReadBudget(getServices)
  expect(visible).toMatchObject({ ok: true, budget: { incomes: [], historicalLinks: [{ id: INCOME_ID, accountId: ACCOUNT_ID }] } })
  await expect(write({ ...command, accountId: OTHER_ACCOUNT })).resolves.toEqual({ ok: false, code: 'OPERATION_WRONG_ACCOUNT' })
  await expect(write({ action: 'save-settings', plannedSavingsCents: 500 })).resolves.toMatchObject({ ok: true })
  await expect(handleWriteBudget({ data: { command, expected: { month: SETTINGS.month, revision: 0 } }, getServices }))
    .resolves.toEqual({ ok: false, code: 'STALE_BUDGET' })
  await expect(write(command)).resolves.toMatchObject({ ok: true, record: { ...historical, transactionId: null } })
  await expect(handleReadBudget(getServices)).resolves.toMatchObject({ ok: true, budget: { historicalLinks: [] } })
})
