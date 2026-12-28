import { createPrivateKey } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import { SignJWT } from 'jose'
import { BankClientError } from '@/features/bank-sync/application/ports/bank-client-error'

const ISSUER = 'enablebanking.com'
const AUDIENCE = 'api.enablebanking.com'
const ALGORITHM = 'RS256'
const TOKEN_LIFETIME_SECONDS = 300

/**
 * Signs a five-minute Enable Banking token using the configured private key.
 * @param params The application ID, absolute key path, current time and optional timeout.
 * @returns A signed bearer token.
 * @throws BankClientError without disclosing any key or filesystem details.
 */
export async function signBankToken(params: {
  applicationId: string
  keyPath: string
  now: Date
  signal?: AbortSignal
}): Promise<string> {
  if (!isAbsolute(params.keyPath)) {
    throw new BankClientError({ code: 'SIGNING_KEY_INVALID' })
  }

  try {
    const key = createPrivateKey(await readFile(params.keyPath, { signal: params.signal }))
    const issuedAt = Math.floor(params.now.getTime() / 1000)
    return await new SignJWT()
      .setProtectedHeader({ alg: ALGORITHM, kid: params.applicationId, typ: 'JWT' })
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setIssuedAt(issuedAt)
      .setExpirationTime(issuedAt + TOKEN_LIFETIME_SECONDS)
      .sign(key)
  } catch {
    if (params.signal?.aborted) {
      throw new BankClientError({ code: 'REQUEST_TIMEOUT' })
    }
    throw new BankClientError({ code: 'SIGNING_KEY_INVALID' })
  }
}
