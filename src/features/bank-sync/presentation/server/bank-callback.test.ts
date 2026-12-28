import { randomUUID } from 'node:crypto'
import { drizzle } from 'drizzle-orm/node-postgres'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BankClient } from '@/features/bank-sync/application/ports/bank-client'
import type { BankAccessCloser } from '@/features/bank-sync/application/ports/bank-access.repository'
import { StorageError } from '@/shared/database/storage-error'
import { BankClientError } from '@/features/bank-sync/application/ports/bank-client-error'
import type { BankOperationBatch } from '@/features/bank-sync/domain/bank-operation'
import { DrizzleAuthorizationRepository } from '@/features/bank-sync/infrastructure/database/drizzle-authorization.repository.server'
import { authorizationStateProvider } from '@/features/bank-sync/infrastructure/di/authorization-state.server'
import { EnableBankingClient } from '@/features/bank-sync/infrastructure/enable-banking/enable-banking-client.server'
import { FICTIONAL_ACCOUNT, FICTIONAL_SESSION, makeBankBatch, SYNC_DATE } from '@/features/bank-sync/infrastructure/memory/bank-fixtures'
import { InMemoryBankRepository } from '@/features/bank-sync/infrastructure/memory/in-memory-bank.repository'
import { handleBankCallback } from '@/features/bank-sync/presentation/server/bank-callback.server'
import { handleStartBankAuthorization } from '@/features/bank-sync/presentation/server/start-bank-authorization.server'
import { createPostgresPool } from '@/shared/database/postgres-pool.server'

vi.mock('@/features/bank-sync/infrastructure/enable-banking/bank-token.server', () => ({
  signBankToken: vi.fn().mockResolvedValue('fictional-signature'),
}))

const BANK_NAME = 'CIC Fictional Bank'
const CONSENT_URL = 'https://bank.example.test/consent'
const CALLBACK_URL = 'https://app.example.test/api/bank/callback'
const CONSENT_SECONDS = 86_400
const CODE = 'fictional-code'
const LABEL = 'Fictional purchase absent from logs'
const EMPTY_BATCH = makeBankBatch({ booked: [], pending: [] })

function setup() {
  const repository = new InMemoryBankRepository(randomUUID)
  const clock = { now: vi.fn(() => SYNC_DATE), monotonicMs: () => 0 }
  const bank = {
    listInstitutions: vi.fn<BankClient['listInstitutions']>().mockResolvedValue([
      { name: BANK_NAME, customerTypes: ['personal', 'business'], maximumConsentValiditySeconds: CONSENT_SECONDS },
    ]),
    startAuthorization: vi.fn<BankClient['startAuthorization']>().mockResolvedValue(CONSENT_URL),
    exchangeCode: vi.fn<BankClient['exchangeCode']>().mockResolvedValue(FICTIONAL_SESSION),
    fetchTransactions: vi.fn<BankClient['fetchTransactions']>().mockResolvedValue(EMPTY_BATCH),
  }
  const accessCloser = { closeSession: vi.fn<BankAccessCloser['closeSession']>().mockResolvedValue(undefined) }
  const services = { bank, accessCloser, clock, authorization: repository, sync: repository, stateProvider: authorizationStateProvider, bankName: BANK_NAME }
  return { repository, bank, accessCloser, clock, services, getServices: () => services }
}

async function start(fixture: ReturnType<typeof setup>) {
  await expect(handleStartBankAuthorization({ data: { kind: 'professional' }, getServices: fixture.getServices }))
    .resolves.toEqual({ ok: true, next: 'redirect', url: CONSENT_URL })
  const call = fixture.bank.startAuthorization.mock.lastCall
  expect(call?.[0]).toMatchObject({ customerType: 'business', maximumConsentValiditySeconds: CONSENT_SECONDS })
  return call?.[0].state ?? ''
}

function callback(params: { fixture: ReturnType<typeof setup>; state?: string; cancelled?: boolean }) {
  const query = new URLSearchParams({ code: CODE })
  if (params.state !== undefined) {
    query.set('state', params.state)
  }
  if (params.cancelled) {
    query.set('error', 'access_denied')
    query.set('error_description', LABEL)
  }
  return handleBankCallback({ getServices: params.fixture.getServices, request: new Request(`${CALLBACK_URL}?${query}`) })
}

function captureConsole() {
  return [
    vi.spyOn(console, 'info').mockImplementation(() => undefined),
    vi.spyOn(console, 'warn').mockImplementation(() => undefined),
    vi.spyOn(console, 'error').mockImplementation(() => undefined),
    vi.spyOn(console, 'log').mockImplementation(() => undefined),
  ]
}

afterEach(() => vi.restoreAllMocks())

describe('bank authorization callback', () => {
  it('consumes only the digest and returns 303 while the first sync is in flight', async () => {
    const fixture = setup()
    const history = Promise.withResolvers<BankOperationBatch>()
    fixture.bank.fetchTransactions.mockReturnValue(history.promise)
    const state = await start(fixture)
    expect(Buffer.from(state, 'base64url')).toHaveLength(32)
    expect([...fixture.repository.attempts.keys()]).toEqual([authorizationStateProvider.digest(state)])
    const response = await callback({ fixture, state })
    expect(response.status).toBe(303)
    expect(response.headers.get('Location')).toBe('/comptes')
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(fixture.bank.exchangeCode).toHaveBeenCalledWith({ code: CODE, userAgent: undefined })
    expect(fixture.bank.fetchTransactions).toHaveBeenCalledWith(expect.objectContaining({ strategy: 'longest' }))
    expect([...fixture.repository.runs.values()][0]?.status).toBe('running')
    history.resolve(EMPTY_BATCH)
    await vi.waitFor(() => expect([...fixture.repository.runs.values()][0]?.status).toBe('succeeded'))
  })

  it('returns a safe notice when reconnecting preserves the kind for a linked income', async () => {
    const fixture = setup()
    const save = fixture.repository.saveAuthorization.bind(fixture.repository)
    vi.spyOn(fixture.repository, 'saveAuthorization').mockImplementation(async (params) =>
      (await save(params)).map((account) => ({ ...account, kindPreservedForIncome: true })))
    const response = await callback({ fixture, state: await start(fixture) })
    expect(response.status).toBe(303)
    expect(response.headers.get('Location')).toBe('/comptes?typeConserve=1')
    expect(fixture.accessCloser.closeSession).not.toHaveBeenCalled()
    await vi.waitFor(() => expect([...fixture.repository.runs.values()][0]?.status).toBe('succeeded'))
  })

  it('rejects missing, unknown, and expired state before calling the bank', async () => {
    const fixture = setup()
    const state = await start(fixture)
    fixture.clock.now.mockReturnValue(new Date('2026-03-15T12:30:00Z'))
    for (const invalid of [undefined, 'unknown-state', state]) {
      const response = await callback({ fixture, state: invalid })
      expect(response.status).toBe(400)
      await expect(response.text()).resolves.toContain('Cette demande de connexion a expiré ou a déjà été utilisée.')
    }
    expect(fixture.bank.exchangeCode).not.toHaveBeenCalled()
    expect(fixture.bank.fetchTransactions).not.toHaveBeenCalled()
    expect(fixture.repository.connections.size).toBe(0)
  })

  it('lets only one of two simultaneous callbacks connect and rejects further replay', async () => {
    const fixture = setup()
    const state = await start(fixture)
    const responses = await Promise.all([callback({ fixture, state }), callback({ fixture, state })])
    expect(responses.map(({ status }) => status)).toEqual([303, 400])
    await expect(responses[1]?.text()).resolves.toContain('Cette demande de connexion a expiré ou a déjà été utilisée.')
    await expect((await callback({ fixture, state })).text()).resolves.toContain('Cette demande de connexion a expiré ou a déjà été utilisée.')
    expect(fixture.bank.exchangeCode).toHaveBeenCalledTimes(1)
    expect(fixture.repository.connections.size).toBe(1)
  })

  it('consumes a cancelled attempt and ignores the raw bank description', async () => {
    const fixture = setup()
    const state = await start(fixture)
    const response = await callback({ fixture, state, cancelled: true })
    expect(response.status).toBe(400)
    expect(response.headers.get('Content-Type')).toContain('text/html')
    const html = await response.text()
    expect(html).toContain('L’autorisation bancaire est manquante ou a été annulée.')
    expect(html).toContain('<a href="/comptes">Retour aux comptes</a>')
    expect(html).toContain('<html lang="fr">')
    expect(html).not.toContain(LABEL)
    expect(html).not.toContain(state)
    await expect((await callback({ fixture, state })).text()).resolves.toContain('Cette demande de connexion a expiré ou a déjà été utilisée.')
    expect(fixture.bank.exchangeCode).not.toHaveBeenCalled()
    expect(fixture.repository.connections.size).toBe(0)
  })

  it('rejects an expired code and an empty account list without creating a connection', async () => {
    captureConsole()
    const fixture = setup()
    fixture.bank.exchangeCode.mockRejectedValueOnce(new BankClientError({ code: 'EXPIRED_AUTHORIZATION_CODE' }))
      .mockResolvedValueOnce({ ...FICTIONAL_SESSION, accounts: [] })
    for (const message of ['L’autorisation bancaire a expiré', 'La banque n’a renvoyé aucun compte lié.']) {
      const state = await start(fixture)
      await expect((await callback({ fixture, state })).text()).resolves.toContain(message)
      await expect((await callback({ fixture, state })).text()).resolves.toContain('Cette demande de connexion a expiré ou a déjà été utilisée.')
    }
    expect(fixture.repository.connections.size).toBe(0)
    expect(fixture.bank.fetchTransactions).not.toHaveBeenCalled()
    expect(fixture.accessCloser.closeSession).toHaveBeenCalledExactlyOnceWith(FICTIONAL_SESSION.sessionId)
  })

  it('reports an empty result if deleting its unused access fails', async () => {
    const fixture = setup()
    fixture.bank.exchangeCode.mockResolvedValue({ ...FICTIONAL_SESSION, accounts: [] })
    fixture.accessCloser.closeSession.mockRejectedValue(new BankClientError({ code: 'NETWORK_ERROR' }))
    const response = await callback({ fixture, state: await start(fixture) })
    expect(response.status).toBe(400)
    expect(await response.text()).toContain('Révoquez-le auprès de votre banque ou dans Enable Banking.')
    expect(fixture.accessCloser.closeSession).toHaveBeenCalledExactlyOnceWith(FICTIONAL_SESSION.sessionId)
    expect(fixture.repository.connections.size).toBe(0)
  })

  it.each([
    { code: 'NETWORK_ERROR', message: 'Impossible de joindre la banque.', cause: new TypeError(LABEL) },
    { code: 'REQUEST_TIMEOUT', message: 'Le délai de la demande a expiré.', cause: new DOMException(LABEL, 'TimeoutError') },
  ])('warns about an open access when the session response stream fails ($code)', async ({ message, cause }) => {
    const logs = captureConsole()
    const fixture = setup()
    const body = new ReadableStream({ start(controller) { controller.error(cause) } })
    const request = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(body))
    const client = new EnableBankingClient({
      config: { applicationId: 'fictional-app', keyPath: 'unused', bankName: BANK_NAME, redirectUrl: CALLBACK_URL },
      request,
      clock: fixture.clock,
    })
    fixture.bank.exchangeCode.mockImplementation(client.exchangeCode.bind(client))
    const state = await start(fixture)
    const response = await callback({ fixture, state })
    expect(response.status).toBe(400)
    const html = await response.text()
    expect(html).toContain(message)
    expect(html).toContain('L’accès bancaire peut encore être ouvert. Révoquez-le auprès de votre banque ou dans Enable Banking.')
    expect(html).not.toContain(LABEL)
    await expect((await callback({ fixture, state })).text()).resolves.toContain('Cette demande de connexion a expiré ou a déjà été utilisée.')
    expect(request).toHaveBeenCalledTimes(1)
    expect(request.mock.calls[0]?.[1]?.method).toBe('POST')
    expect(new URL(String(request.mock.calls[0]?.[0])).pathname).toBe('/sessions')
    expect(fixture.accessCloser.closeSession).not.toHaveBeenCalled()
    expect(fixture.bank.fetchTransactions).not.toHaveBeenCalled()
    expect(fixture.repository.connections.size).toBe(0)
    expect(JSON.stringify(logs.flatMap((log) => log.mock.calls))).not.toContain(LABEL)
  })

  it.each([true, false])('handles save failure with commit not attempted = %s', async (commitNotAttempted) => {
    captureConsole()
    const fixture = setup()
    vi.spyOn(fixture.repository, 'saveAuthorization').mockRejectedValue(new StorageError(commitNotAttempted))
    const response = await callback({ fixture, state: await start(fixture) })
    expect(response.status).toBe(500)
    const message = await response.text()
    expect(message).not.toContain(FICTIONAL_SESSION.sessionId)
    if (commitNotAttempted) {
      expect(fixture.accessCloser.closeSession).toHaveBeenCalledExactlyOnceWith(FICTIONAL_SESSION.sessionId)
      expect(message).toContain('La base de données locale est inaccessible.')
    } else {
      expect(fixture.accessCloser.closeSession).not.toHaveBeenCalled()
      expect(message).toContain('Révoquez-le auprès de votre banque ou dans Enable Banking.')
    }
    expect(fixture.bank.fetchTransactions).not.toHaveBeenCalled()
  })

  it('fails a sync that exceeds its combined response budget and stores no operations', async () => {
    captureConsole()
    const fixture = setup()
    const operation = { status: 'BOOK', transaction_amount: { amount: '9.35', currency: 'EUR' }, credit_debit_indicator: 'DBIT', booking_date: '2026-03-10' }
    const keys = ['page-two', 'page-three', null]
    const sixMebibytes = 6 * 1024 * 1024
    const request = vi.fn<typeof fetch>().mockImplementation(async () => {
      const index = request.mock.calls.length - 1
      const json = JSON.stringify({ transactions: [operation], continuation_key: keys[index] })
      return new Response(json.padEnd(sixMebibytes, ' '))
    })
    const client = new EnableBankingClient({
      config: { applicationId: 'fictional-app', keyPath: 'unused', bankName: BANK_NAME, redirectUrl: CALLBACK_URL },
      request,
      clock: fixture.clock,
    })
    fixture.bank.fetchTransactions.mockImplementation(client.fetchTransactions.bind(client))
    expect((await callback({ fixture, state: await start(fixture) })).status).toBe(303)
    await vi.waitFor(() => expect([...fixture.repository.runs.values()])
      .toMatchObject([{ status: 'failed', code: 'SYNC_DATA_LIMIT' }]))
    expect(request).toHaveBeenCalledTimes(3)
    expect(fixture.repository.operations.size).toBe(0)
  })

  it('records a failed third page for one account and completes the next account', async () => {
    captureConsole()
    const fixture = setup()
    const second = { ...FICTIONAL_ACCOUNT, uid: 'e2222222-2222-4222-8222-222222222222', identificationHash: 'another-fingerprint' }
    fixture.bank.exchangeCode.mockResolvedValue({ ...FICTIONAL_SESSION, accounts: [FICTIONAL_ACCOUNT, second] })
    const operation = { status: 'BOOK', transaction_amount: { amount: '9.35', currency: 'EUR' }, credit_debit_indicator: 'DBIT', booking_date: '2026-03-10' }
    const request = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ transactions: [operation], continuation_key: 'page-two' }))
      .mockResolvedValueOnce(Response.json({ transactions: [], continuation_key: 'page-three' }))
      .mockResolvedValueOnce(Response.json({ error: 'ASPSP_ERROR', message: LABEL }, { status: 403 }))
      .mockResolvedValueOnce(Response.json({ transactions: [operation], continuation_key: null }))
    const client = new EnableBankingClient({
      config: { applicationId: 'fictional-app', keyPath: 'unused', bankName: BANK_NAME, redirectUrl: CALLBACK_URL },
      request,
      clock: fixture.clock,
    })
    fixture.bank.fetchTransactions.mockImplementation(client.fetchTransactions.bind(client))
    expect((await callback({ fixture, state: await start(fixture) })).status).toBe(303)
    await vi.waitFor(() => expect([...fixture.repository.runs.values()]).toMatchObject([
      { status: 'failed', code: 'ASPSP_ERROR' }, { status: 'succeeded' },
    ]))
    expect(request.mock.calls.map(([url]) => new URL(String(url)).pathname)).toEqual([
      ...Array<string>(3).fill(`/accounts/${FICTIONAL_ACCOUNT.uid}/transactions`),
      `/accounts/${second.uid}/transactions`,
    ])
    const firstId = fixture.repository.accounts.get(FICTIONAL_ACCOUNT.identificationHash)?.accountId ?? ''
    const secondId = fixture.repository.accounts.get(second.identificationHash)?.accountId ?? ''
    expect(fixture.repository.operations.has(firstId)).toBe(false)
    expect(fixture.repository.operations.get(secondId)?.booked.size).toBe(1)
  })
})

describe('authorization server action', () => {
  it('suggests CIC matches and refuses an unavailable kind before creating state', async () => {
    const fixture = setup()
    const input = { data: { kind: 'professional' }, getServices: fixture.getServices }
    fixture.bank.listInstitutions.mockResolvedValue([
      { name: 'CIC branch', customerTypes: ['business'], maximumConsentValiditySeconds: CONSENT_SECONDS },
      { name: 'Unrelated bank', customerTypes: ['business'], maximumConsentValiditySeconds: CONSENT_SECONDS },
    ])
    await expect(handleStartBankAuthorization(input)).resolves.toEqual({ ok: true, next: 'choose_institution', names: ['CIC branch'] })
    fixture.bank.listInstitutions.mockResolvedValue([
      { name: BANK_NAME, customerTypes: ['personal'], maximumConsentValiditySeconds: CONSENT_SECONDS },
    ])
    await expect(handleStartBankAuthorization(input)).resolves.toEqual({ ok: false, code: 'UNSUPPORTED_ACCOUNT_KIND' })
    expect(fixture.bank.startAuthorization).not.toHaveBeenCalled()
    expect(fixture.repository.attempts.size).toBe(0)
  })

  it('returns only safe codes for database and bank errors and omits the fictional label from console output', async () => {
    const sinks = captureConsole()
    const fixture = setup()
    const pool = createPostgresPool('postgresql://127.0.0.1:55450/fictional_test')
    vi.spyOn(pool, 'query').mockRejectedValue(new Error(LABEL))
    const data = { kind: 'personal' }
    try {
      const databaseError = await handleStartBankAuthorization({
        data,
        getServices: () => ({ ...fixture.services, authorization: new DrizzleAuthorizationRepository(drizzle({ client: pool })) }),
      })
      expect(databaseError).toEqual({ ok: false, code: 'DATABASE_ERROR' })
      expect(JSON.stringify(databaseError)).not.toContain(LABEL)
      const request = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ error: 'ASPSP_ERROR', message: LABEL }, { status: 403 }))
      const client = new EnableBankingClient({
        config: { applicationId: 'fictional-app', keyPath: 'unused', bankName: BANK_NAME, redirectUrl: CALLBACK_URL },
        request,
        clock: fixture.clock,
      })
      fixture.bank.listInstitutions.mockImplementation(client.listInstitutions.bind(client))
      const bankError = await handleStartBankAuthorization({ data, getServices: fixture.getServices })
      expect(bankError).toEqual({ ok: false, code: 'ASPSP_ERROR' })
      expect(JSON.stringify(bankError)).not.toContain(LABEL)
      const logs = JSON.stringify(sinks.flatMap((sink) => sink.mock.calls))
      expect(logs).toContain('DATABASE_ERROR')
      expect(logs).toContain('ASPSP_ERROR')
      expect(logs).not.toContain(LABEL)
    } finally {
      await pool.end()
    }
  })
})
