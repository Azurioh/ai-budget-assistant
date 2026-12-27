import { isAbsolute } from 'node:path'
import { z } from 'zod'

// Tailscale logins are email-shaped, including provider-qualified names.
const LOGIN_PATTERN = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*$/i
const configSchema = z.object({
  OWNER_TAILSCALE_LOGIN: z.string().regex(LOGIN_PATTERN),
  ENABLE_BANKING_APPLICATION_ID: z.string().trim().min(1),
  ENABLE_BANKING_PRIVATE_KEY_PATH: z.string().refine((path) => isAbsolute(path) && !path.includes('\0')),
  ENABLE_BANKING_REDIRECT_URL: z.url({ protocol: /^https$/ }),
  BANK_ASPSP_NAME: z.string().trim().min(1),
  DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/ }),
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
