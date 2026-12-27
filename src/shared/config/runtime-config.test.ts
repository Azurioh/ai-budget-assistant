import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const SERVER_ENTRY = '.output/server/index.mjs'
const TEST_TIMEOUT_MS = 5_000
const INVALID_LOGIN = 'invalid confidential fixture value'
const BASE_ENV = {
  HOST: '127.0.0.1',
  PORT: '0',
  ENABLE_BANKING_APPLICATION_ID: 'fictional-app-id',
  ENABLE_BANKING_PRIVATE_KEY_PATH: '/example/unused-signing-key.pem',
  ENABLE_BANKING_REDIRECT_URL: 'https://app.example.test/api/bank/callback',
  BANK_ASPSP_NAME: 'Example Bank',
  DATABASE_URL: 'postgresql://fictional@127.0.0.1:55450/budget_poc',
}
const BANK_VARIABLES = [
  'ENABLE_BANKING_APPLICATION_ID',
  'ENABLE_BANKING_PRIVATE_KEY_PATH',
  'ENABLE_BANKING_REDIRECT_URL',
  'BANK_ASPSP_NAME',
  'DATABASE_URL',
] as const

it('defines a local migration command using the checked-in Drizzle configuration', () => {
  const { scripts } = JSON.parse(readFileSync('package.json', 'utf8'))
  expect(scripts['db:migrate']).toBe('node --env-file=.env node_modules/drizzle-kit/bin.cjs migrate')
})

describe('production startup configuration', () => {
  it.each(BANK_VARIABLES)('requires %s at startup', (variable) => {
    const env: NodeJS.ProcessEnv = { ...BASE_ENV, OWNER_TAILSCALE_LOGIN: ['owner', 'example.test'].join('@') }
    delete env[variable]
    const child = spawnSync(process.execPath, [SERVER_ENTRY], {
      env,
      encoding: 'utf8',
      timeout: TEST_TIMEOUT_MS,
      killSignal: 'SIGKILL',
    })
    expect(child.error).toBeUndefined()
    expect(child.status).toBe(1)
    expect(child.stdout).toBe('')
    expect(child.stderr).toContain(`Missing or invalid environment variables: ${variable}`)
  })

  it.each([
    ['ENABLE_BANKING_APPLICATION_ID', ''],
    ['BANK_ASPSP_NAME', ' '],
    ['ENABLE_BANKING_PRIVATE_KEY_PATH', 'invented-relative-path'],
    ['ENABLE_BANKING_REDIRECT_URL', 'invented-invalid-url'],
    ['DATABASE_URL', 'invented-invalid-database-url'],
    ['DATABASE_URL', 'postgresql://'],
    ['DATABASE_URL', 'postgresql://db.example.test/fictional'],
    ['DATABASE_URL', 'postgresql://127.0.0.1/'],
    ['DATABASE_URL', 'postgresql://127.0.0.1/fictional?host=db.example.test'],
    ['ENABLE_BANKING_REDIRECT_URL', 'https://app.example.test/wrong'],
    ['ENABLE_BANKING_REDIRECT_URL', 'https://app.example.test/api/bank/callback?test=1'],
    ['ENABLE_BANKING_REDIRECT_URL', 'https://app.example.test/api/bank/callback#test'],
    ['ENABLE_BANKING_REDIRECT_URL', 'https://app.example.test/api/bank/callback?'],
    ['BANK_PSU_IP', 'invented-invalid-ip'],
  ])('refuses invalid %s without printing its value', (variable, value) => {
    const child = spawnSync(process.execPath, [SERVER_ENTRY], {
      env: { ...BASE_ENV, OWNER_TAILSCALE_LOGIN: ['owner', 'example.test'].join('@'), [variable]: value },
      encoding: 'utf8',
      timeout: TEST_TIMEOUT_MS,
      killSignal: 'SIGKILL',
    })
    expect(child.error).toBeUndefined()
    expect(child.status).toBe(1)
    expect(child.stdout).toBe('')
    expect(child.stderr).toContain(`Missing or invalid environment variables: ${variable}`)
    if (value.trim() !== '') {
      expect(child.stderr).not.toContain(value)
    }
  })

  it.each([
    { label: 'missing', env: BASE_ENV },
    { label: 'empty', env: { ...BASE_ENV, OWNER_TAILSCALE_LOGIN: '' } },
    { label: 'invalid', env: { ...BASE_ENV, OWNER_TAILSCALE_LOGIN: INVALID_LOGIN } },
  ])('refuses to start with a $label owner login', ({ env }) => {
    const child = spawnSync(process.execPath, [SERVER_ENTRY], {
      env,
      encoding: 'utf8',
      timeout: TEST_TIMEOUT_MS,
      killSignal: 'SIGKILL',
    })
    expect(child.error).toBeUndefined()
    expect(child.status).toBe(1)
    expect(child.stdout).toBe('')
    expect(child.stderr).toContain('Missing or invalid environment variables: OWNER_TAILSCALE_LOGIN')
    expect(child.stderr).not.toContain(INVALID_LOGIN)
  })
})
