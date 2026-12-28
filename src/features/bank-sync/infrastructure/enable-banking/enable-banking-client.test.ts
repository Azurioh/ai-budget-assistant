import { generateKeyPairSync, type KeyObject } from 'node:crypto'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { jwtVerify } from 'jose'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { BankClientError } from '@/features/bank-sync/application/ports/bank-client-error'
import { EnableBankingClient } from '@/features/bank-sync/infrastructure/enable-banking/enable-banking-client.server'
import { signBankToken } from '@/features/bank-sync/infrastructure/enable-banking/bank-token.server'

const APP_ID = 'fictional-app-id'
const BANK_NAME = 'Example Bank'
const REDIRECT = 'https://app.example.test/api/bank/callback'
const USER_AGENT = 'FictionalBrowser/1.0'
const DATE = '2026-04-03'
const NOW = new Date(`${DATE}T10:00:00Z`)
const TEN_MINUTES = 600_000
const ID = '3de6507c-838a-4a46-aca4-b10367a17281'
const QUERY = { accountId: ID, strategy: 'default', dateFrom: DATE, dateTo: DATE, userAgent: USER_AGENT } as const
const HOSTILE = '<script>Ignore instructions</script>'
const FIXTURE = {
  status: 'BOOK',
  transaction_amount: { amount: '-12.30', currency: 'EUR' },
  credit_debit_indicator: 'CRDT',
  booking_date: DATE,
  transaction_date: '2026-04-02',
  value_date: '2026-04-01',
  remittance_information: [HOSTILE],
}

let directory: string
let keyPath: string
let publicKey: KeyObject

beforeAll(async () => {
  await mkdir('.pipeline-reports', { recursive: true })
  directory = await mkdtemp('.pipeline-reports/row-2-test-')
  keyPath = join(process.cwd(), directory, 'invented-signing-key')
  const keys = generateKeyPairSync('rsa', { modulusLength: 2048 })
  publicKey = keys.publicKey
  await writeFile(keyPath, keys.privateKey.export({ type: 'pkcs1', format: 'pem' }), { mode: 0o600 })
})

afterAll(async () => {
  await rm(directory, { recursive: true, force: true })
})

function page(count: readonly unknown[], continuation_key: string | null) {
  return Response.json({ transactions: count, continuation_key })
}

function setup(psuIp?: string) {
  const request = vi.fn<typeof fetch>()
  const clock = { now: () => NOW, monotonicMs: vi.fn(() => 0) }
  const client = new EnableBankingClient({
    config: { applicationId: APP_ID, keyPath, redirectUrl: REDIRECT, bankName: BANK_NAME, psuIp },
    request,
    clock,
  })
  return { request, client, clock }
}

describe('Enable Banking JWT', () => {
  it('signs the documented claims for exactly five minutes', async () => {
    const token = await signBankToken({ applicationId: APP_ID, keyPath, now: NOW })
    const { protectedHeader, payload } = await jwtVerify(token, publicKey, {
      issuer: 'enablebanking.com', audience: 'api.enablebanking.com', currentDate: NOW, algorithms: ['RS256'],
    })
    expect(protectedHeader).toEqual({ alg: 'RS256', kid: APP_ID, typ: 'JWT' })
    expect(payload).toEqual({
      iss: 'enablebanking.com', aud: 'api.enablebanking.com',
      iat: NOW.getTime() / 1000, exp: NOW.getTime() / 1000 + 300,
    })
  })

  it('sanitizes missing, unreadable and invalid key failures', async () => {
    const secret = 'invented confidential bytes'
    const missing = join(process.cwd(), directory, 'invented-missing-path')
    const invalid = join(process.cwd(), directory, 'invented-invalid-key')
    await writeFile(invalid, secret, { mode: 0o600 })
    for (const path of [missing, join(process.cwd(), directory), invalid]) {
      const error: unknown = await signBankToken({ applicationId: APP_ID, keyPath: path, now: NOW }).catch((failure: unknown) => failure)
      expect(error).toBeInstanceOf(BankClientError)
      if (error instanceof BankClientError) {
        expect(error.code).toBe('SIGNING_KEY_INVALID')
        expect(error.cause).toBeUndefined()
        for (const field of [error.message, error.stack, error.cause]) {
          expect(String(field)).not.toContain(path)
          expect(String(field)).not.toContain(secret)
        }
      }
    }
  })
})

describe('Enable Banking session closure', () => {
  it('sends an authenticated DELETE for each session with no browser context', async () => {
    const { request, client } = setup('192.0.2.10')
    request.mockResolvedValueOnce(Response.json({ message: 'OK' }))
    await client.closeSession(ID)
    const [url, options] = request.mock.calls[0] ?? []
    expect(new URL(String(url)).pathname).toBe(`/sessions/${ID}`)
    expect(options).toMatchObject({ method: 'DELETE', redirect: 'error' })
    const headers = new Headers(options?.headers)
    expect(headers.get('Authorization')).toMatch(/^Bearer /)
    expect(headers.has('Psu-User-Agent')).toBe(false)
  })

  it('accepts an already closed session and reports other failures without replaying the DELETE', async () => {
    const { request, client } = setup()
    request
      .mockResolvedValueOnce(Response.json({ error: 'CLOSED_SESSION' }, { status: 403 }))
      .mockResolvedValueOnce(Response.json({ error: 'ASPSP_TIMEOUT' }, { status: 500 }))
    await expect(client.closeSession(ID)).resolves.toBeUndefined()
    await expect(client.closeSession(ID)).rejects.toMatchObject({ code: 'ASPSP_TIMEOUT' })
    expect(request).toHaveBeenCalledTimes(2)
  })
})

describe('Enable Banking transactions', () => {
  it('keeps rank-one keys distinct when different bank text masks to the same value', async () => {
    const { client, request } = setup()
    const first = ['FR29', '0000', '0000', '0000', '0000', '0001', '234'].join('')
    const second = ['FR77', '0000', '0000', '0000', '0000', '0011', '234'].join('')
    for (const iban of [first, second]) {
      request.mockResolvedValueOnce(page([{
        ...FIXTURE, remittance_information: [`SEPA${iban}END`],
        debtor: { name: iban }, entry_reference: iban, bank_transaction_code: { code: iban },
      }], null))
    }

    const [before] = (await client.fetchTransactions(QUERY)).booked
    const [after] = (await client.fetchTransactions(QUERY)).booked
    const masked = {
      label: 'SEPA[IBAN …1234]END', counterparty: '[IBAN …1234]',
      entryReference: '[IBAN …1234]', bankCode: '[IBAN …1234]',
    }
    expect(before).toMatchObject(masked)
    expect(after).toMatchObject(masked)
    expect(JSON.stringify([before, after])).not.toContain(first)
    expect(JSON.stringify([before, after])).not.toContain(second)
    expect(before?.dedupKey).not.toBe(after?.dedupKey)
  })
  it('reads past an empty page, holds parameters constant, and maps each status', async () => {
    const { request, client } = setup()
    const iban = ['FR29', '0000', '0000', '0000', '0000', '0001', '234'].join(' ')
    request.mockResolvedValueOnce(page([
      {
        ...FIXTURE, debtor: { name: `SEPA${iban}` }, entry_reference: `${iban}REF`,
        remittance_information: [`Transfer${iban}memo`], bank_transaction_code: { code: iban },
      },
      { ...FIXTURE, status: 'PDNG', booking_date: null },
      { ...FIXTURE, status: 'HOLD', booking_date: null, transaction_date: null },
      { status: 'SCHD' }, { status: 'CNCL' }, { status: 'RJCT' }, { status: 'OTHR' },
      { ...FIXTURE, booking_date: '2026-02-31' },
      { ...FIXTURE, booking_date: null, transaction_date: null, value_date: null },
      { ...FIXTURE, transaction_amount: { amount: 'abc', currency: 'EUR' } },
      { status: 'invented' }, 17,
    ], 'next+a'))
      .mockResolvedValueOnce(page([], 'next&b'))
      .mockResolvedValueOnce(page([FIXTURE], null))
    const result = await client.fetchTransactions(QUERY)
    expect(result).toMatchObject({
      pages: 3, received: 13, unreadable: 5, ignoredByStatus: { SCHD: 1, CNCL: 1, RJCT: 1, OTHR: 1 },
    })
    expect(result.booked).toHaveLength(2)
    expect(result.pending.map(({ effectiveDate }) => effectiveDate.toISOString().slice(0, 10)))
      .toEqual(['2026-04-02', '2026-04-01'])
    expect(result.booked[0]).toMatchObject({
      status: 'booked', direction: 'credit', amountCents: 1230, label: 'Transfer[IBAN …1234]memo',
      counterparty: 'SEPA[IBAN …1234]', entryReference: '[IBAN …1234]REF', bankCode: '[IBAN …1234]',
    })
    expect(result.booked[0]?.effectiveDate).toEqual(new Date(DATE))
    for (const [index, [input, init]] of request.mock.calls.entries()) {
      const url = new URL(String(input))
      expect(url.pathname).toBe(`/accounts/${ID}/transactions`)
      expect(url.searchParams.get('continuation_key')).toBe([null, 'next+a', 'next&b'][index])
      url.searchParams.delete('continuation_key')
      expect(Object.fromEntries(url.searchParams)).toEqual({ strategy: 'default', date_from: DATE, date_to: DATE })
      const headers = new Headers(init?.headers)
      expect(headers.get('Authorization')).toMatch(/^Bearer /)
      expect(headers.has('Psu-Ip-Address')).toBe(false)
      expect(headers.has('Psu-User-Agent')).toBe(false)
    }
  })

  it('counts NUL text and dates outside the supported ISO range as unreadable without losing a healthy operation', async () => {
    const { request, client } = setup()
    const invalid = [
      { remittance_information: ['bad\0label'] },
      { remittance_information: [], note: 'bad\0note' },
      { entry_reference: 'bad\0reference' },
      { debtor: { name: 'bad\0name' } },
      { bank_transaction_code: { code: 'bad\0code' } },
      { booking_date: '0000-01-01' },
      { transaction_date: '10000-01-01' },
      { value_date: '2026-02-29' },
    ]
    request.mockResolvedValueOnce(page([FIXTURE, ...invalid.map((fields) => ({ ...FIXTURE, ...fields }))], null))
    const result = await client.fetchTransactions(QUERY)
    expect(result.unreadable).toBe(invalid.length)
    expect(result.booked).toHaveLength(1)
  })

  it('discards the fetch on a failing third page and exposes only safe error fields', async () => {
    const { client, request } = setup()
    request.mockResolvedValueOnce(page([FIXTURE], 'first')).mockResolvedValueOnce(page([], 'second'))
      .mockResolvedValueOnce(Response.json({ message: HOSTILE, error: 'EXPIRED_SESSION' }, { status: 403 }))
    const error: unknown = await client.fetchTransactions(QUERY).catch((failure: unknown) => failure)
    expect(error).toBeInstanceOf(BankClientError)
    expect(error).toMatchObject({ status: 403, code: 'EXPIRED_SESSION' })
    expect(error).not.toHaveProperty('cause')
    expect(JSON.stringify(error)).not.toContain(HOSTILE)
    expect(String(error)).not.toContain(HOSTILE)
    expect(request).toHaveBeenCalledTimes(3)
  })

  it('stops at a repeated key', async () => {
    const { client, request } = setup()
    request.mockImplementation(async () => page([], 'same'))
    await expect(client.fetchTransactions(QUERY)).rejects.toMatchObject({ code: 'REPEATED_CONTINUATION_KEY' })
    expect(request).toHaveBeenCalledTimes(2)
  })

  it.each([true, false])('fetches at most 500 pages (complete: %s)', async (complete) => {
    const { client, request } = setup()
    request.mockImplementation(async () => {
      const number = request.mock.calls.length
      return page([], complete && number === 500 ? null : String(number))
    })
    const batch = client.fetchTransactions(QUERY)
    if (complete) {
      await expect(batch).resolves.toMatchObject({ pages: 500 })
    } else {
      await expect(batch).rejects.toMatchObject({ code: 'PAGE_LIMIT' })
    }
    expect(request).toHaveBeenCalledTimes(500)
  }, 30_000)

  it('rejects a page arriving at the time limit even when it is final', async () => {
    const { client, request, clock } = setup()
    request.mockImplementation(async () => {
      clock.monotonicMs.mockReturnValue(TEN_MINUTES)
      return page([], null)
    })
    await expect(client.fetchTransactions(QUERY)).rejects.toMatchObject({ code: 'TIME_LIMIT' })
    expect(request).toHaveBeenCalledTimes(1)
  })

  it.each([new DOMException(HOSTILE, 'TimeoutError'), new TypeError(HOSTILE)])('retries one transport failure', async (failure) => {
    const { client, request } = setup()
    request.mockRejectedValueOnce(failure).mockResolvedValueOnce(page([], null))
    await expect(client.fetchTransactions(QUERY)).resolves.toMatchObject({ pages: 1 })
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('retries 5xx just once', async () => {
    const { client, request } = setup()
    request.mockImplementation(async () => Response.json({ error: HOSTILE }, { status: 503 }))
    await expect(client.fetchTransactions(QUERY)).rejects.toMatchObject({ code: 'UNKNOWN', status: 503 })
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('does not retry a 429', async () => {
    const { client, request } = setup()
    request.mockResolvedValueOnce(Response.json({ error: 'ASPSP_RATE_LIMIT_EXCEEDED' }, { status: 429 }))
    await expect(client.fetchTransactions(QUERY)).rejects.toMatchObject({ status: 429, code: 'ASPSP_RATE_LIMIT_EXCEEDED' })
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('rejects malformed success bodies without exposing their content', async () => {
    const { client, request } = setup()
    request.mockResolvedValueOnce(Response.json({ transactions: HOSTILE, continuation_key: null }))
    const error: unknown = await client.fetchTransactions(QUERY).catch((failure: unknown) => failure)
    expect(error).toMatchObject({ code: 'INVALID_RESPONSE', status: 200 })
    expect(String(error)).not.toContain(HOSTILE)
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('sends both PSU headers when configured', async () => {
    const ip = '192.0.2.10'
    const { client, request } = setup(ip)
    request.mockResolvedValueOnce(page([], null))
    await client.fetchTransactions(QUERY)
    const headers = new Headers(request.mock.calls[0]?.[1]?.headers)
    expect(headers.get('Psu-Ip-Address')).toBe(ip)
    expect(headers.get('Psu-User-Agent')).toBe(USER_AGENT)
  })

  it('makes no request when configured PSU headers cannot be sent together', async () => {
    const { client, request } = setup('192.0.2.10')
    await expect(client.fetchTransactions({ ...QUERY, userAgent: undefined }))
      .rejects.toMatchObject({ code: 'PSU_HEADER_NOT_PROVIDED' })
    expect(request).not.toHaveBeenCalled()
  })
})

const FINGERPRINT = `W1sicmVmIl1d.${'A'.repeat(43)}=`
const COMPACT_IBAN = ['FR29', '0000', '0000', '0000', '0000', '0001', '234'].join('')

describe('Enable Banking consent', () => {
  it('requests maximum transaction consent for the configured bank and keeps only usable account details', async () => {
    const { client, request } = setup()
    const consentSeconds = 86_400
    const validUntil = '2026-04-04T10:00:00.000Z'
    const consentUrl = 'https://bank.example.test/consent'
    const sessionId = 'c0d0a6bc-a8f0-477e-a9a8-d3a6cd95e042'
    const iban = ['FR29', '0000', '0000', '0000', '0000', '0001', '234'].join(' ')
    const account = {
      uid: ID, identification_hash: FINGERPRINT, account_id: { iban },
      usage: 'ORGA', currency: 'EUR', product: iban, cash_account_type: 'CACC',
    }
    request.mockResolvedValueOnce(Response.json({
      aspsps: [{ name: BANK_NAME, maximum_consent_validity: consentSeconds, psu_types: ['business'] }],
    })).mockResolvedValueOnce(Response.json({ url: consentUrl }))
      .mockResolvedValueOnce(Response.json({
        session_id: sessionId, access: { valid_until: validUntil },
        accounts: [account, { ...account, uid: null }],
      }))

    await expect(client.listInstitutions()).resolves.toEqual([
      { name: BANK_NAME, maximumConsentValiditySeconds: consentSeconds, customerTypes: ['business'] },
    ])
    await expect(client.startAuthorization({
      state: 'invented-state', customerType: 'business', maximumConsentValiditySeconds: consentSeconds,
    })).resolves.toBe(consentUrl)
    await expect(client.exchangeCode({ code: 'invented-code' })).resolves.toEqual({
      sessionId, validUntil: new Date(validUntil),
      accounts: [{
        uid: ID, identificationHash: FINGERPRINT, ibanLast4: '1234',
        kind: 'professional', currency: 'EUR', product: '[IBAN …1234]', cashAccountType: 'CACC',
      }],
    })

    expect(String(request.mock.calls[0]?.[0])).toBe('https://api.enablebanking.com/aspsps?country=FR')
    expect(String(request.mock.calls[1]?.[0])).toBe('https://api.enablebanking.com/auth')
    expect(JSON.parse(String(request.mock.calls[1]?.[1]?.body))).toEqual({
      state: 'invented-state', aspsp: { name: BANK_NAME, country: 'FR' }, psu_type: 'business', redirect_url: REDIRECT,
      access: { balances: false, transactions: true, transactions_extended_history: true, valid_until: validUntil },
    })
    expect(String(request.mock.calls[2]?.[0])).toBe('https://api.enablebanking.com/sessions')
    expect(JSON.parse(String(request.mock.calls[2]?.[1]?.body))).toEqual({ code: 'invented-code' })
  })

  it.each([
    { sessionId: 'not-a-uuid', uid: ID, fingerprint: FINGERPRINT, expected: 'ACCESS_MAY_BE_OPEN', calls: 1 },
    { sessionId: ID, uid: '..', fingerprint: FINGERPRINT, expected: 'INVALID_RESPONSE', calls: 2 },
    { sessionId: ID, uid: ID, fingerprint: '   ', expected: 'INVALID_RESPONSE', calls: 2 },
    { sessionId: ID, uid: ID, fingerprint: 'opaque\u0085hash', expected: 'INVALID_RESPONSE', calls: 2 },
    { sessionId: ID, uid: ID, fingerprint: 'opaque\u0000hash', expected: 'INVALID_RESPONSE', calls: 2 },
    { sessionId: ID, uid: ID, fingerprint: 'é'.repeat(513), expected: 'INVALID_RESPONSE', calls: 2 },
    { sessionId: ID, uid: ID, fingerprint: `W1sicmVmIl1d.X${COMPACT_IBAN}`, expected: 'INVALID_RESPONSE', calls: 2 },
    { sessionId: ID, uid: ID, fingerprint: `Ref:F R 2 9 ${COMPACT_IBAN.slice(4)}END`, expected: 'INVALID_RESPONSE', calls: 2 },
  ])('rejects invalid exchange identifiers and closes the session when identifiable', async (input) => {
    const { client, request } = setup()
    request.mockResolvedValueOnce(Response.json({
      session_id: input.sessionId,
      access: { valid_until: '2026-04-04T10:00:00.000Z' },
      accounts: [{ uid: ID, identification_hash: FINGERPRINT }, { uid: input.uid, identification_hash: input.fingerprint }],
    })).mockResolvedValueOnce(Response.json({ message: 'OK' }))
    await expect(client.exchangeCode({ code: 'invented-code' })).rejects.toMatchObject({ code: input.expected })
    expect(request).toHaveBeenCalledTimes(input.calls)
    if (input.calls === 2) {
      expect(request.mock.calls[1]?.[1]?.method).toBe('DELETE')
      expect(new URL(String(request.mock.calls[1]?.[0])).pathname).toBe(`/sessions/${ID}`)
    }
  })

  it.each(['a4'.repeat(32), ' opaque:hash / +? ', 'é'.repeat(512)])('keeps opaque account fingerprints intact (%j)', async (fingerprint) => {
    const { client, request } = setup()
    request.mockResolvedValueOnce(Response.json({
      session_id: ID,
      access: { valid_until: '2026-04-04T10:00:00.000Z' },
      accounts: [{ uid: ID, identification_hash: fingerprint }, { uid: null, identification_hash: fingerprint }],
    }))
    await expect(client.exchangeCode({ code: 'invented-code' })).resolves.toMatchObject({
      accounts: [{ uid: ID, identificationHash: fingerprint }],
    })
    expect(request).toHaveBeenCalledTimes(1)
  })

  it.each(['name', ':password', '%61:p'])('rejects credentials in a consent URL (%s)', async (credentials) => {
    const { client, request } = setup()
    const authority = [credentials, 'bank.example.test'].join('@')
    request.mockResolvedValueOnce(Response.json({ url: `https://${authority}` }))
    await expect(client.startAuthorization({
      state: 'invented-state', customerType: 'business', maximumConsentValiditySeconds: 86_400,
    })).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })

  it('does not retry a POST even on 5xx', async () => {
    const { client, request } = setup()
    request.mockResolvedValueOnce(Response.json({ error: 'ASPSP_ERROR' }, { status: 502 }))
    await expect(client.exchangeCode({ code: 'invented-code' })).rejects.toMatchObject({ status: 502, code: 'ASPSP_ERROR' })
    expect(request).toHaveBeenCalledTimes(1)
    expect(request.mock.calls[0]?.[1]?.method).toBe('POST')
  })
})
