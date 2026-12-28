import { isIPv4 } from 'node:net'
import { isAbsolute } from 'node:path'
import { z } from 'zod'

// Tailscale logins are email-shaped, including provider-qualified names.
const LOGIN_PATTERN = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*$/i
const CALLBACK_PATH = '/api/bank/callback'

function isLocalDatabaseUrl(value: string): boolean {
  try {
    const url = new URL(value)
    const hostname = url.hostname.toLowerCase()
    const loopback = hostname === 'localhost' || hostname === '[::1]' || (isIPv4(hostname) && hostname.startsWith('127.'))
    const database = decodeURIComponent(url.pathname.slice(1))
    // node-postgres gives a query-string host precedence over the URL hostname.
    return loopback && !url.searchParams.has('host') && database.trim() !== '' && !database.includes('/') && !database.includes('\0')
  } catch {
    return false
  }
}

function isCallbackUrl(value: string): boolean {
  const url = URL.parse(value)
  return url !== null && url.pathname === CALLBACK_PATH && !/[?#]/.test(url.href)
}

const configSchema = z.object({
  OWNER_TAILSCALE_LOGIN: z.string().regex(LOGIN_PATTERN),
  ENABLE_BANKING_APPLICATION_ID: z.string().trim().min(1),
  ENABLE_BANKING_PRIVATE_KEY_PATH: z.string().refine((path) => isAbsolute(path) && !path.includes('\0')),
  ENABLE_BANKING_REDIRECT_URL: z.url({ protocol: /^https$/ }).refine(isCallbackUrl),
  BANK_ASPSP_NAME: z.string().trim().min(1),
  DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/ }).refine(isLocalDatabaseUrl),
  BANK_PSU_IP: z.union([z.ipv4(), z.ipv6(), z.literal('').transform(() => undefined)]).optional(),
})

class RuntimeConfigError extends Error {
  constructor(names: readonly string[]) {
    super(`Missing or invalid environment variables: ${names.join(', ')}`)
    this.name = 'RuntimeConfigError'
  }
}

let config: Readonly<z.infer<typeof configSchema>> | undefined

/**
 * Reads the validated configuration for this process.
 * @returns The startup configuration.
 * @throws RuntimeConfigError if a required variable is missing or invalid.
 */
export function getRuntimeConfig() {
  if (config === undefined) {
    const result = configSchema.safeParse(process.env)
    if (!result.success) {
      const names = new Set(result.error.issues.map((issue) => String(issue.path[0])))
      throw new RuntimeConfigError([...names])
    }
    config = Object.freeze(result.data)
  }

  return config
}
