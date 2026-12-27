import { z } from 'zod'
import { BANK_RESPONSE_CODES, BankClientError } from '@/features/bank-sync/application/ports/bank-client-error'
import { signBankToken } from '@/features/bank-sync/infrastructure/enable-banking/bank-token.server'
import type { DateProvider } from '@/shared/providers/date.provider'

const REQUEST_TIMEOUT_MS = 60_000
const MAX_RESPONSE_BYTES = 8 * 1024 * 1024
const ATTEMPTS = 2
const HTTP_REQUEST_TIMEOUT = 408
const HTTP_RATE_LIMIT = 429
const HTTP_SERVER_ERROR = 500
const HTTP_SERVER_ERROR_END = 600
const errorSchema = z.object({ error: z.enum(BANK_RESPONSE_CODES) })

interface BankRequest<Output> {
  readonly url: URL
  readonly method: 'GET' | 'POST' | 'DELETE'
  readonly schema: z.ZodType<Output>
  readonly body?: object
  readonly userAgent?: string
  readonly deadline?: number
  readonly budget?: { remainingBytes: number }
}

function canRetry(error: BankClientError): boolean {
  if (error.status !== null) {
    return error.status === HTTP_REQUEST_TIMEOUT
      || (error.status >= HTTP_SERVER_ERROR && error.status < HTTP_SERVER_ERROR_END)
      || (error.status !== HTTP_RATE_LIMIT && error.code === 'ASPSP_TIMEOUT')
  }
  return error.code === 'NETWORK_ERROR' || error.code === 'REQUEST_TIMEOUT'
}

async function readJson({ response, budget }: { response: Response; budget?: { remainingBytes: number } }): Promise<unknown> {
  const reader = response.body?.getReader()
  if (reader === undefined) {
    return undefined
  }

  const decoder = new TextDecoder()
  let bytes = 0
  let text = ''
  let chunk = await reader.read()
  for (; !chunk.done; chunk = await reader.read()) {
    bytes += chunk.value.byteLength
    if (budget !== undefined) {
      budget.remainingBytes -= chunk.value.byteLength
      if (budget.remainingBytes < 0) {
        void reader.cancel().catch(() => undefined)
        throw new BankClientError({ code: 'SYNC_DATA_LIMIT' })
      }
    }
    if (bytes > MAX_RESPONSE_BYTES) {
      void reader.cancel().catch(() => undefined)
      return undefined
    }
    text += decoder.decode(chunk.value, { stream: true })
  }

  try {
    return JSON.parse(text + decoder.decode())
  } catch {
    return undefined
  }
}

/** Sends signed HTTPS requests and validates responses without exposing bank data. */
export class BankHttp {
  /** @param options Credentials, testable clock and HTTP transport. */
  constructor(private readonly options: {
    applicationId: string
    keyPath: string
    psuIp?: string
    clock: DateProvider
    request: typeof fetch
  }) {}

  /**
   * @param call The bank endpoint, validation schema and request parameters.
   * @returns The validated response body.
   * @throws BankClientError if the request, response or deadline fails.
   */
  async send<Output>(call: BankRequest<Output>): Promise<Output> {
    for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
      try {
        return await this.sendOnce(call)
      } catch (error) {
        this.remainingTimeout(call.deadline)
        if (!(error instanceof BankClientError)) {
          throw new BankClientError({ code: 'INVALID_RESPONSE' })
        }
        if (call.method !== 'GET' || attempt === ATTEMPTS || !canRetry(error)) {
          throw error
        }
      }
    }
    throw new BankClientError({ code: 'UNKNOWN' })
  }

  private remainingTimeout(deadline: number | undefined): number {
    if (deadline === undefined) {
      return REQUEST_TIMEOUT_MS
    }
    const remaining = deadline - this.options.clock.monotonicMs()
    if (remaining <= 0) {
      throw new BankClientError({ code: 'TIME_LIMIT' })
    }
    return Math.min(REQUEST_TIMEOUT_MS, Math.ceil(remaining))
  }

  private async sendOnce<Output>(call: BankRequest<Output>): Promise<Output> {
    const signal = AbortSignal.timeout(this.remainingTimeout(call.deadline))
    const { applicationId, keyPath, clock, psuIp, request } = this.options
    const token = await signBankToken({ applicationId, keyPath, now: clock.now(), signal })
    const headers = new Headers({ Authorization: `Bearer ${token}`, Accept: 'application/json' })

    // Session cleanup is an application request without a browser.
    if (psuIp !== undefined && call.method !== 'DELETE') {
      if (!call.userAgent?.trim()) {
        throw new BankClientError({ code: 'PSU_HEADER_NOT_PROVIDED' })
      }
      try {
        headers.set('Psu-Ip-Address', psuIp)
        headers.set('Psu-User-Agent', call.userAgent)
      } catch {
        throw new BankClientError({ code: 'PSU_HEADER_INVALID' })
      }
    }

    if (call.body !== undefined) {
      headers.set('Content-Type', 'application/json')
    }

    let response: Response | undefined
    let body: unknown
    try {
      signal.throwIfAborted()
      response = await request(call.url, {
        method: call.method,
        headers,
        body: call.body === undefined ? undefined : JSON.stringify(call.body),
        redirect: 'error',
        signal,
      })
      body = await readJson({ response, budget: call.budget })
    } catch (error) {
      if (error instanceof BankClientError) {
        throw error
      }
      if (response !== undefined && !response.ok) {
        throw new BankClientError({ code: 'UNKNOWN', status: response.status })
      }
      const timedOut = signal.aborted || (error instanceof DOMException && error.name === 'TimeoutError')
      throw new BankClientError({ code: timedOut ? 'REQUEST_TIMEOUT' : 'NETWORK_ERROR' })
    }

    this.remainingTimeout(call.deadline)
    if (!response.ok) {
      const parsed = errorSchema.safeParse(body)
      throw new BankClientError({ code: parsed.success ? parsed.data.error : 'UNKNOWN', status: response.status })
    }

    const result = call.schema.safeParse(body)
    if (!result.success) {
      throw new BankClientError({ code: 'INVALID_RESPONSE', status: response.status })
    }
    return result.data
  }
}
