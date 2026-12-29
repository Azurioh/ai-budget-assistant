import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readdir, readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { test as base } from '@playwright/test'
import pg from 'pg'
import { FIXTURE_INSTANT } from './fixture-instant.mjs'

const CI_DATABASE = /^postgresql:\/\/budget_poc:ci_credential@127\.0\.0\.1:[1-9][0-9]{0,4}\/budget_poc_test$/
const OWNER = ['screen-fixture', 'example.test'].join('@')
const LISTENING = /Listening on:\s+(http:\/\/127\.0\.0\.1:[0-9]+\/)/
const MONTH_DAY_FORMAT = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone: 'Europe/Paris' })

function fixtureDatabase() {
  const dsn = process.env.TEST_DATABASE_URL ?? ''
  if (process.env.CI !== 'true' || process.env.GITHUB_ACTIONS !== 'true'
      || process.env.SCREEN_FIXTURES !== '1' || !CI_DATABASE.test(dsn)) {
    throw new TypeError('Screen tests require the isolated, fictional PostgreSQL service in CI.')
  }
  return new URL(dsn)
}

async function setupSchema(pool, schema) {
  const names = await readdir('drizzle')
  const migrations = names.filter((name) => name.endsWith('.sql')).toSorted()
  for (const migration of migrations) {
    const sql = await readFile(new URL(`../../drizzle/${migration}`, import.meta.url), 'utf8')
    await pool.query(sql.replaceAll('"public".', `"${schema}".`))
  }
}

function startApp({ database, fixedClock }) {
  const preload = fixedClock ? ['--import', new URL('./freeze-server-date.mjs', import.meta.url).href] : []
  return spawn(process.execPath, [...preload, '.output/server/index.mjs'], {
    env: {
      HOST: '127.0.0.1',
      PORT: '0',
      OWNER_TAILSCALE_LOGIN: OWNER,
      ENABLE_BANKING_APPLICATION_ID: 'fictional-screen-app',
      ENABLE_BANKING_PRIVATE_KEY_PATH: '/dev/null/unused-signing-key.pem',
      ENABLE_BANKING_REDIRECT_URL: 'https://app.example.test/api/bank/callback',
      BANK_ASPSP_NAME: 'Example Bank',
      DATABASE_URL: database.href,
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
}

async function appAddress(server) {
  let output = ''
  const timeout = setTimeout(() => { server.kill('SIGTERM') }, 8000)
  try {
    for await (const chunk of server.stdout.iterator({ destroyOnReturn: false })) {
      output += String(chunk)
      const url = LISTENING.exec(output)?.[1]
      if (url && new URL(url).port !== '3200') {
        return url
      }
    }
    throw new TypeError('The fictional screen server failed to start on its ephemeral port.')
  } finally {
    clearTimeout(timeout)
    server.stdout.resume()
  }
}

async function stopApp(server) {
  if (server && server.exitCode === null && server.signalCode === null) {
    const stopped = once(server, 'exit')
    server.kill('SIGTERM')
    await stopped
  }
}

/** Real production app with an independently seeded fictional schema for each test. */
export const test = base.extend({
  extraHTTPHeaders: { 'Tailscale-User-Login': OWNER },
  fixedClock: [false, { option: true }],
  page: async ({ page, fixedClock }, use) => {
    if (fixedClock) {
      await page.clock.setFixedTime(FIXTURE_INSTANT)
    }
    await use(page)
  },
  app: async ({ fixedClock }, use) => {
    const database = fixtureDatabase()
    const schema = 'screens_' + randomUUID().replaceAll('-', '')
    const admin = new pg.Pool({ connectionString: database.href })
    database.searchParams.set('options', `--search_path=${schema}`)
    const pool = new pg.Pool({ connectionString: database.href })
    let server
    try {
      await admin.query(`CREATE SCHEMA "${schema}"`)
      await setupSchema(pool, schema)
      server = startApp({ database, fixedClock })
      const address = await appAddress(server)
      await use({ address, pool })
    } finally {
      await stopApp(server)
      await pool.end()
      try {
        await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`)
      } finally {
        await admin.end()
      }
    }
  },
  baseURL: async ({ app }, use) => { await use(app.address) },
})

/** Set the browser's monotonic clock for pointer-delay checks. */
export async function setMonotonicTime({ page, milliseconds }) {
  await page.evaluate((time) => { Object.defineProperty(performance, 'now', { configurable: true, value: () => time }) }, milliseconds)
}

function dates(instant) {
  const today = MONTH_DAY_FORMAT.format(instant)
  const month = today.slice(0, 7) + '-01'
  const previous = new Date(month + 'T12:00:00Z')
  previous.setUTCDate(0)
  return { today, month, day: Number(today.slice(8)), previous: previous.toISOString().slice(0, 7) + '-15' }
}

/** @param pool Database pool for the test's isolated schema.
 * @returns Fixture dates and bank operation IDs.
 */
export function seedMonth(pool) {
  return seedSnapshot({ pool, instant: new Date() })
}

/** @param pool Database pool for a test using the fixed clock.
 * @returns Fixture dates and bank operation IDs.
 */
export function seedFixedMonth(pool) {
  return seedSnapshot({ pool, instant: new Date(FIXTURE_INSTANT) })
}

async function seedSnapshot({ pool, instant }) {
  const { today, month, day, previous } = dates(instant)
  const reference = new Date(instant.getTime() - 2 * 24 * 60 * 60 * 1000)
  const { rows: [{ id: connection }] } = await pool.query(`
    INSERT INTO connections (session_id, requested_kind, valid_until, status, created_at)
    VALUES ('fictional-session', 'professional', $1::timestamptz - interval '1 day', 'expired', $2)
    RETURNING id`, [instant, reference])
  const { rows: [pro, perso] } = await pool.query(`
    INSERT INTO accounts (identification_hash, connection_id, uid, kind, iban_last4, currency, last_booked_sync_at)
    VALUES ('fixture-pro', $1, 'fictional-pro', 'professional', '0123', 'EUR', $2),
           ('fixture-perso', $1, 'fictional-perso', 'personal', '0456', 'EUR', $2)
    RETURNING id`, [connection, reference])
  await pool.query(`
    INSERT INTO sync_runs (account_id, status, strategy, started_at, finished_at, pages,
                           received, inserted, already_known, repeated_in_fetch, pending, unreadable)
    VALUES ($1,'succeeded','default',$3,$3,1,3,3,0,0,0,0),
           ($2,'succeeded','default',$3,$3,1,2,2,0,0,0,0)`, [pro.id, perso.id, reference])
  const { rows: [credit, debit, proTransfer, persoTransfer, pastCredit] } = await pool.query(`
    INSERT INTO transactions (account_id, source, status, dedup_key, amount_cents, currency, direction, effective_date, label, first_seen_at)
    VALUES ($1,'bank','booked','credit',150000,'EUR','credit',$3,'Crédit fictif',$5),
           ($2,'bank','booked','debit',10000,'EUR','debit',$3,'Prélèvement fictif',$5),
           ($1,'bank','booked','pro-transfer',12000,'EUR','debit',$3,'VIR SEPA FICTIF',$5),
           ($2,'bank','booked','perso-transfer',12000,'EUR','debit',$3,'VIR SEPA FICTIF',$5),
           ($1,'bank','booked','past-credit',70000,'EUR','credit',$4,'Crédit antérieur fictif',$5)
    RETURNING id`, [pro.id, perso.id, today, previous, reference])
  await pool.query("INSERT INTO budget_months VALUES ($1, 'bnc', false, 0, $2)", [month, instant])
  await pool.query("INSERT INTO fixed_charges (month, name, amount_cents, day) VALUES ($1, 'Charge fictive', 10000, $2)", [month, day])
  await pool.query(`INSERT INTO incomes (source, amount_cents, account_kind, certainty, expected_on, received_on, transaction_id, created_at)
    VALUES ('Client fictif', 150000, 'professional', 'sure', $1, $1, null, $4),
           ('Revenu à reporter', 40000, 'personal', 'sure', $2, null, null, $4),
           ('Revenu historique fictif', 70000, 'professional', 'sure', $2, $2, $3, $4)`, [today, previous, pastCredit.id, instant])
  return { today, month, day, pro: pro.id, perso: perso.id, credit: credit.id, debit: debit.id, proTransfer: proTransfer.id, persoTransfer: persoTransfer.id }
}

/** @param pool Database pool for the test's isolated schema.
 * @returns One hundred current-month operations and their relevant dates.
 */
export async function seedOperations(pool) {
  const fixture = await seedFixedMonth(pool)
  const { today, day, perso, proTransfer, persoTransfer } = fixture
  const older = today.slice(0, 8) + String(day - 1).padStart(2, '0')
  await pool.query(`
    INSERT INTO transactions (account_id, source, status, dedup_key, amount_cents, currency, direction, effective_date, label, first_seen_at)
    SELECT $1::uuid, 'bank', 'booked', 'ops-' || n, 100 * n, 'EUR', 'debit', $2::date, 'Marché fictif ' || n, $3
    FROM generate_series(1, 90) AS invented(n)`, [perso, today, FIXTURE_INSTANT])
  await pool.query(`
    INSERT INTO transactions (account_id, source, status, dedup_key, amount_cents, currency, direction, effective_date, label, first_seen_at)
    VALUES ($1,'bank','booked','coffee',1250,'EUR','debit',$2,'Café Étoilé',$4),
           ($1,'bank','booked','hostile',845,'EUR','debit',$2,'<strong data-fixture="hostile">Mention fictive</strong>',$4),
           ($1,'bank','booked','foreign',777,'USD','debit',$2,'Commerce étranger fictif',$4),
           ($1,'bank','pending',NULL,678,'EUR','debit',$2,'Carte en attente fictive',$4),
           ($1,'bank','booked','refund',250,'EUR','credit',$2,'Remboursement fictif',$4),
           ($1,'bank','booked','older',2345,'EUR','debit',$3,'Ancien atelier',$4)`, [perso, today, older, FIXTURE_INSTANT])
  await pool.query(`INSERT INTO operation_corrections (transaction_id, treatment, answered_at)
    SELECT id, 'refund', $1 FROM transactions WHERE dedup_key = 'refund'`, [FIXTURE_INSTANT])
  await pool.query(`INSERT INTO savings_accounts (name, balance_cents, balance_updated_on)
    VALUES ('Livret Horizon', 10000, $1)`, [today])
  await pool.query("UPDATE transactions SET label = 'VIR LIVRET HORIZON EXEMPLE' WHERE id IN ($1, $2)", [proTransfer, persoTransfer])
  return { ...fixture, older }
}
