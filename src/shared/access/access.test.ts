import { spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const SERVER_ENTRY = '.output/server/index.mjs'
const SSR_ASSETS = '.output/server/_ssr'
const LOOPBACK = '127.0.0.1'
const OWNER_LOGIN = ['owner', 'example.test'].join('@')
const OTHER_LOGIN = ['other', 'example.test'].join('@')
const LOGIN_HEADER = 'Tailscale-User-Login'
const PAGE_HEADING = '<h1>Comptes</h1>'
const READ_FAILURE = 'Impossible de charger les données bancaires.'
const READ_ERROR_CODE = 'BANK_DATA_UNAVAILABLE'
const SERVER_FUNCTION_ID = /id: "([a-f0-9]{64})",\s+name: "getBankDashboard"/
const LISTENING_URL = /Listening on:\s+(http:\/\/127\.0\.0\.1:[0-9]+\/)/
const TEST_TIMEOUT_MS = 5_000
const API_PATH = '/api/unknown'

let server: ChildProcess | undefined
let baseUrl: string
let serverFunctionPath: string

async function findServerFunctionPath() {
  const files = await readdir(SSR_ASSETS)
  for (const file of files) {
    if (file.startsWith('bank-sync.functions-') && file.endsWith('.mjs')) {
      const source = await readFile(join(SSR_ASSETS, file), 'utf8')
      const id = SERVER_FUNCTION_ID.exec(source)?.[1]
      if (id) {
        return `/_serverFn/${id}`
      }
    }
  }
  throw new TypeError('The production build does not expose the dashboard server function.')
}

async function waitForServer(process: ChildProcess) {
  const signal = AbortSignal.timeout(TEST_TIMEOUT_MS)
  let output = ''
  for await (const chunk of process.stdout ?? []) {
    signal.throwIfAborted()
    output += String(chunk)
    const address = LISTENING_URL.exec(output)?.[1]
    if (address) {
      return address
    }
  }
  throw new TypeError('The production server did not start.')
}

async function request(params: { path: string; login?: string; fetchSite?: string; redirect?: RequestRedirect }) {
  const headers = new Headers({
    'Sec-Fetch-Site': params.fetchSite ?? 'same-origin',
    'x-tsr-serverfn': 'true',
  })
  if (params.login !== undefined) {
    headers.set(LOGIN_HEADER, params.login)
  }
  return fetch(new URL(params.path, baseUrl), { headers, redirect: params.redirect, signal: AbortSignal.timeout(TEST_TIMEOUT_MS) })
}

beforeAll(async () => {
  serverFunctionPath = await findServerFunctionPath()
  server = spawn(process.execPath, [SERVER_ENTRY], {
    env: {
      OWNER_TAILSCALE_LOGIN: OWNER_LOGIN,
      HOST: LOOPBACK,
      PORT: '0',
      ENABLE_BANKING_APPLICATION_ID: 'fictional-app-id',
      ENABLE_BANKING_PRIVATE_KEY_PATH: '/example/unused-signing-key.pem',
      ENABLE_BANKING_REDIRECT_URL: 'https://app.example.test/api/bank/callback',
      BANK_ASPSP_NAME: 'Example Bank',
      DATABASE_URL: 'postgresql://fictional@127.0.0.1:1/unreachable_test',
    },
    stdio: ['ignore', 'pipe', 'ignore'],
  })
  baseUrl = await waitForServer(server)
})

afterAll(async () => {
  if (server && server.exitCode === null && server.signalCode === null) {
    const exited = once(server, 'exit')
    server.kill('SIGTERM')
    await exited
  }
})

describe('owner access on the production server', () => {
  it.each([
    { name: 'missing', login: undefined },
    { name: 'empty', login: '' },
    { name: 'different', login: OTHER_LOGIN },
    { name: 'combined', login: `${OWNER_LOGIN}, ${OTHER_LOGIN}` },
  ])('refuses a $name login at each entry point', async ({ login }) => {
    for (const path of ['/', serverFunctionPath, API_PATH]) {
      const response = await request({ path, login })
      expect(response.status, path).toBe(403)
      expect(response.headers.get('Referrer-Policy'), path).toBe('no-referrer')
      expect(await response.text(), path).toBe('Forbidden')
    }
  })

  it('serves Mois at the root for the owner', async () => {
    const response = await request({ path: '/', login: OWNER_LOGIN, redirect: 'manual' })
    expect(response.status).toBe(200)
    expect(response.headers.get('Location')).toBeNull()
    const html = await response.text()
    expect(html).toContain('<h1>Budget indisponible</h1>')
    expect(html).not.toMatch(/ECONNREFUSED|unreachable_test|postgresql:\/\//)
  })

  it('redirects a legacy account bookmark to Comptes with its search', async () => {
    const search = '?account=95b23108-9863-42d2-baa5-95e3d3dd0ed0&page=2'
    const response = await request({ path: `/${search}`, login: OWNER_LOGIN, redirect: 'manual' })
    expect(response.status).toBe(307)
    expect(response.headers.get('Location')).toBe(`/comptes${search}`)
  })

  it('serves the page and its stylesheet only to the owner', async () => {
    const response = await request({ path: '/comptes', login: OWNER_LOGIN.toUpperCase() })
    expect(response.status).toBe(200)
    expect(response.headers.get('Referrer-Policy')).toBe('no-referrer')
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(response.headers.get('Content-Security-Policy')).toBe("frame-ancestors 'none'; img-src 'self' data: blob:")
    const html = await response.text()
    expect(html).toContain('<html lang="fr" data-theme="light">')
    expect(html).toContain(PAGE_HEADING)
    expect(html).toContain(READ_FAILURE)
    expect(html).not.toMatch(/ECONNREFUSED|unreachable_test|postgresql:\/\//)
    const stylesheet = /href="(\/assets\/[^"]+\.css)"/.exec(html)?.[1]
    if (!stylesheet) {
      throw new TypeError('The page does not include its stylesheet.')
    }

    const denied = await request({ path: stylesheet })
    expect(denied.status).toBe(403)
    expect(denied.headers.get('Referrer-Policy')).toBe('no-referrer')
    expect(await denied.text()).toBe('Forbidden')

    const asset = await request({ path: stylesheet, login: OWNER_LOGIN })
    expect(asset.status).toBe(200)
    expect(asset.headers.get('Referrer-Policy')).toBe('no-referrer')
    expect(asset.headers.get('Content-Type')).toContain('text/css')
    await asset.arrayBuffer()
  })

  it('lets the owner through the API access guard to normal routing', async () => {
    const response = await request({ path: API_PATH, login: OWNER_LOGIN })
    expect(response.status).toBe(404)
    expect(response.headers.get('Referrer-Policy')).toBe('no-referrer')
    await response.text()
  })

  it('serves a same-origin call to the server function for the owner', async () => {
    const response = await request({ path: serverFunctionPath, login: OWNER_LOGIN })
    expect(response.status).toBe(200)
    expect(response.headers.get('Referrer-Policy')).toBe('no-referrer')
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    const body = await response.text()
    expect(body).toContain(READ_ERROR_CODE)
    expect(body).not.toMatch(/ECONNREFUSED|unreachable_test|postgresql:\/\//)
  })

  it('refuses a cross-site server function call even for the owner', async () => {
    const response = await request({
      path: serverFunctionPath,
      login: OWNER_LOGIN,
      fetchSite: 'cross-site',
    })
    expect(response.status).toBe(403)
    expect(response.headers.get('Referrer-Policy')).toBe('no-referrer')
    expect(await response.text()).toBe('Forbidden')
  })
})
