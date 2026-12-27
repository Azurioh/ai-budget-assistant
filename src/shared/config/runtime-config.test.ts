import { spawnSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'

const SERVER_ENTRY = '.output/server/index.mjs'
const TEST_TIMEOUT_MS = 5_000
const INVALID_LOGIN = 'invalid confidential fixture value'
const BASE_ENV = { HOST: '127.0.0.1', PORT: '0' }

describe('production startup configuration', () => {
  it.each([
    { label: 'missing', env: BASE_ENV },
    { label: 'empty', env: { ...BASE_ENV, OWNER_TAILSCALE_LOGIN: '' } },
    { label: 'invalid', env: { ...BASE_ENV, OWNER_TAILSCALE_LOGIN: INVALID_LOGIN } },
  ])('refuses to start with a $label owner login', ({ env }) => {
    const child = spawnSync(process.execPath, [SERVER_ENTRY], {
      env,
      encoding: 'utf8',
      timeout: TEST_TIMEOUT_MS,
    })
    expect(child.error).toBeUndefined()
    expect(child.status).toBe(1)
    expect(child.stdout).toBe('')
    expect(child.stderr).toContain('Missing or invalid environment variables: OWNER_TAILSCALE_LOGIN')
    expect(child.stderr).not.toContain(INVALID_LOGIN)
  })
})
