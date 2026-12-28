import { z } from 'zod'
import type { BankAccessCloser } from '@/features/bank-sync/application/ports/bank-access.repository'
import type { BankClient, TransactionQuery } from '@/features/bank-sync/application/ports/bank-client'
import { BankClientError } from '@/features/bank-sync/application/ports/bank-client-error'
import type { BankOperation, BankOperationBatch, IgnoredBankStatus } from '@/features/bank-sync/domain/bank-operation'
import { deduplicateBooked, type PreparedBookedOperation } from '@/features/bank-sync/domain/deduplicate-booked.server'
import { maskIbans } from '@/features/bank-sync/domain/mask-ibans'
import { BankHttp } from '@/features/bank-sync/infrastructure/enable-banking/bank-http.server'
import { mapTransaction } from '@/features/bank-sync/infrastructure/enable-banking/transaction-mapper.server'
import { getRuntimeConfig } from '@/shared/config/runtime-config.server'
import type { DateProvider } from '@/shared/providers/date.provider'
import { dateFromEpoch, dateFromIso, realDateProvider } from '@/shared/providers/real-date.provider'

const API_ORIGIN = 'https://api.enablebanking.com'
const COUNTRY = 'FR'
const PAGE_LIMIT = 500
const SYNC_DATA_LIMIT_BYTES = 16 * 1024 * 1024
const MAX_FINGERPRINT_BYTES = 1024
const CONTROL_CHARACTER = /\p{Cc}/u
const NON_WHITESPACE = /[^\s\u0085]/u
const SYNC_LIMIT_MS = 10 * 60 * 1000
const accountIdSchema = z.uuid()
const sessionIdSchema = z.uuid()
const closedSessionSchema = z.object({ message: z.literal('OK') })
const INACTIVE_SESSION_CODES = new Set(['CLOSED_SESSION', 'REVOKED_SESSION', 'EXPIRED_SESSION', 'SESSION_DOES_NOT_EXIST'])
const institutionSchema = z.object({
  aspsps: z.array(z.object({
    name: z.string().min(1),
    maximum_consent_validity: z.int().positive(),
    psu_types: z.array(z.enum(['personal', 'business'])),
  })),
})
const authSchema = z.object({ url: z.url({ protocol: /^https$/ }).pipe(z.string().refine(isCredentialFree)) })
const fingerprintSchema = z.string().refine(isFingerprint)
const sessionIdResponseSchema = z.object({ session_id: sessionIdSchema })
const sessionSchema = z.object({
  session_id: sessionIdSchema,
  access: z.object({ valid_until: z.iso.datetime({ offset: true }) }),
  accounts: z.array(z.object({
    uid: accountIdSchema.nullish(),
    identification_hash: fingerprintSchema,
    account_id: z.object({ iban: z.string().nullish() }).nullish(),
    usage: z.enum(['PRIV', 'ORGA']).nullish(),
    currency: z.string().regex(/^[A-Z]{3}$/).nullish(),
    product: z.string().nullish(),
    cash_account_type: z.string().nullish(),
  })),
})
const pageSchema = z.object({
  transactions: z.array(z.unknown()),
  continuation_key: z.string().min(1).nullish(),
})

interface EnableBankingConfig {
  readonly applicationId: string
  readonly keyPath: string
  readonly redirectUrl: string
  readonly bankName: string
  readonly psuIp?: string
}

function isCredentialFree(value: string): boolean {
  const { username, password } = new URL(value)
  return username === '' && password === ''
}

function isFingerprint(value: string): boolean {
  // The text column also has a unique B-tree index. Bound the encoded size.
  return Buffer.byteLength(value, 'utf8') <= MAX_FINGERPRINT_BYTES
    && NON_WHITESPACE.test(value) && !CONTROL_CHARACTER.test(value) && maskIbans(value) === value
}

function lastFourIban(value: string | null | undefined): string | null {
  const compact = value?.replaceAll(' ', '').toUpperCase()
  if (compact === undefined || !/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(compact)) {
    return null
  }
  return compact.slice(-4)
}

function transactionUrl(query: TransactionQuery): URL {
  if (!accountIdSchema.safeParse(query.accountId).success) {
    throw new BankClientError({ code: 'INVALID_ACCOUNT_ID' })
  }
  const url = new URL(`/accounts/${query.accountId}/transactions`, API_ORIGIN)
  url.searchParams.set('strategy', query.strategy)
  if (query.dateFrom !== undefined) {
    url.searchParams.set('date_from', query.dateFrom)
  }
  if (query.dateTo !== undefined) {
    url.searchParams.set('date_to', query.dateTo)
  }
  return url
}

/** Enable Banking adapter for the bank access and operation ports. */
export class EnableBankingClient implements BankClient, BankAccessCloser {
  private readonly http: BankHttp

  /** @param options The bank settings, HTTP transport and date provider. */
  constructor(private readonly options: {
    config: EnableBankingConfig
    request: typeof fetch
    clock: DateProvider
  }) {
    this.http = new BankHttp({ ...options.config, request: options.request, clock: options.clock })
  }

  /** @inheritdoc */
  async listInstitutions(userAgent?: string) {
    const url = new URL('/aspsps', API_ORIGIN)
    url.searchParams.set('country', COUNTRY)
    const result = await this.http.send({ url, method: 'GET', schema: institutionSchema, userAgent })
    return result.aspsps.map((institution) => ({
      name: institution.name,
      customerTypes: institution.psu_types,
      maximumConsentValiditySeconds: institution.maximum_consent_validity,
    }))
  }

  /** @inheritdoc */
  async startAuthorization(params: Parameters<BankClient['startAuthorization']>[0]): Promise<string> {
    const { config, clock } = this.options
    const validUntil = dateFromEpoch(clock.now().getTime() + params.maximumConsentValiditySeconds * 1000)
    if (!Number.isFinite(validUntil.getTime())) {
      throw new BankClientError({ code: 'INVALID_RESPONSE' })
    }

    const result = await this.http.send({
      url: new URL('/auth', API_ORIGIN),
      method: 'POST',
      schema: authSchema,
      userAgent: params.userAgent,
      body: {
        aspsp: { name: config.bankName, country: COUNTRY },
        psu_type: params.customerType,
        redirect_url: config.redirectUrl,
        state: params.state,
        access: {
          balances: false,
          transactions: true,
          transactions_extended_history: true,
          valid_until: validUntil.toISOString(),
        },
      },
    })
    return result.url
  }

  /** @inheritdoc */
  async exchangeCode(params: Parameters<BankClient['exchangeCode']>[0]) {
    const body = await this.http.send({
      url: new URL('/sessions', API_ORIGIN),
      method: 'POST',
      schema: z.unknown(),
      userAgent: params.userAgent,
      body: { code: params.code },
    }).catch((error: unknown) => {
      if (error instanceof BankClientError && (error.code === 'NETWORK_ERROR' || error.code === 'REQUEST_TIMEOUT')) {
        throw new BankClientError({ code: error.code, accessMayBeOpen: true })
      }
      throw error
    })
    const session = sessionSchema.safeParse(body)
    if (!session.success) {
      const sessionId = sessionIdResponseSchema.safeParse(body)
      if (!sessionId.success) {
        throw new BankClientError({ code: 'ACCESS_MAY_BE_OPEN' })
      }
      try {
        await this.closeSession(sessionId.data.session_id)
      } catch {
        throw new BankClientError({ code: 'ACCESS_MAY_BE_OPEN' })
      }
      throw new BankClientError({ code: 'INVALID_RESPONSE' })
    }
    const result = session.data
    const accounts = []
    for (const account of result.accounts) {
      if (account.uid != null) {
        let kind: 'personal' | 'professional' | null = null
        if (account.usage === 'PRIV') {
          kind = 'personal'
        } else if (account.usage === 'ORGA') {
          kind = 'professional'
        }
        accounts.push({
          uid: account.uid,
          identificationHash: account.identification_hash,
          ibanLast4: lastFourIban(account.account_id?.iban),
          kind,
          currency: account.currency ?? null,
          product: account.product == null ? null : maskIbans(account.product),
          cashAccountType: account.cash_account_type == null ? null : maskIbans(account.cash_account_type),
        })
      }
    }
    return { sessionId: result.session_id, validUntil: dateFromIso(result.access.valid_until), accounts }
  }

  /** @inheritdoc */
  async closeSession(sessionId: string): Promise<void> {
    if (!sessionIdSchema.safeParse(sessionId).success) {
      throw new BankClientError({ code: 'WRONG_REQUEST_PARAMETERS' })
    }
    try {
      await this.http.send({
        url: new URL(`/sessions/${sessionId}`, API_ORIGIN),
        method: 'DELETE',
        schema: closedSessionSchema,
      })
    } catch (error) {
      if (!(error instanceof BankClientError) || !INACTIVE_SESSION_CODES.has(error.code)) {
        throw error
      }
    }
  }

  /** @inheritdoc */
  async fetchTransactions(query: TransactionQuery): Promise<BankOperationBatch> {
    const { clock } = this.options
    const deadline = clock.monotonicMs() + SYNC_LIMIT_MS
    const baseUrl = transactionUrl(query)
    const keys = new Set<string>()
    const budget = { remainingBytes: SYNC_DATA_LIMIT_BYTES }
    const booked: PreparedBookedOperation[] = []
    const pending: BankOperation[] = []
    const ignoredByStatus: Record<IgnoredBankStatus, number> = { SCHD: 0, CNCL: 0, RJCT: 0, OTHR: 0 }
    let continuation: string | null = null
    let pages = 0
    let received = 0
    let unreadable = 0

    do {
      const url = new URL(baseUrl)
      if (continuation !== null) {
        url.searchParams.set('continuation_key', continuation)
      }
      const page = await this.http.send({ url, method: 'GET', schema: pageSchema, userAgent: query.userAgent, deadline, budget })
      pages++
      received += page.transactions.length
      for (const raw of page.transactions) {
        const result = mapTransaction(raw)
        switch (result.kind) {
          case 'booked': booked.push(result.booked); break
          case 'pending': pending.push(result.operation); break
          case 'ignored': ignoredByStatus[result.status]++; break
          case 'unreadable': unreadable++; break
        }
      }

      continuation = page.continuation_key ?? null
      if (continuation !== null) {
        if (keys.has(continuation)) {
          throw new BankClientError({ code: 'REPEATED_CONTINUATION_KEY' })
        }
        keys.add(continuation)
      }
    } while (continuation !== null && pages < PAGE_LIMIT && clock.monotonicMs() < deadline)

    if (continuation !== null && pages === PAGE_LIMIT) {
      throw new BankClientError({ code: 'PAGE_LIMIT' })
    }
    const unique = deduplicateBooked(booked)
    if (clock.monotonicMs() >= deadline) {
      throw new BankClientError({ code: 'TIME_LIMIT' })
    }
    return { booked: unique.operations, pending, pages, received, unreadable, ignoredByStatus, repeatedInFetch: unique.repeatedInFetch }
  }
}

/**
 * Builds the production adapter from the required startup configuration.
 * @returns A bank client using the system clock and HTTP transport.
 * @throws RuntimeConfigError when startup configuration is invalid.
 */
export function buildEnableBankingModule(): BankClient & BankAccessCloser {
  const env = getRuntimeConfig()
  const config = {
    applicationId: env.ENABLE_BANKING_APPLICATION_ID,
    keyPath: env.ENABLE_BANKING_PRIVATE_KEY_PATH,
    redirectUrl: env.ENABLE_BANKING_REDIRECT_URL,
    bankName: env.BANK_ASPSP_NAME,
    psuIp: env.BANK_PSU_IP,
  }
  return new EnableBankingClient({ config, request: fetch, clock: realDateProvider })
}
