import { sql } from 'drizzle-orm'
import { bigint, boolean, check, date, index, integer, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core'
import type { IgnoredBankStatus } from '@/features/bank-sync/domain/bank-operation'

/** Account classifications stored by the POC. */
export const accountKind = pgEnum('account_kind', ['personal', 'professional'])
/** Consent lifecycle. */
export const connectionStatus = pgEnum('connection_status', ['active', 'expired', 'closed'])
/** Persisted bank operation states. */
export const transactionStatus = pgEnum('transaction_status', ['booked', 'pending'])
/** Transaction direction. */
export const transactionDirection = pgEnum('transaction_direction', ['credit', 'debit'])
/** Transaction feed. */
export const transactionSource = pgEnum('transaction_source', ['bank'])
/** Sync run lifecycle. */
export const syncStatus = pgEnum('sync_status', ['running', 'succeeded', 'failed', 'interrupted'])
/** Bank history query modes. */
export const syncStrategy = pgEnum('sync_strategy', ['longest', 'default'])

/** One-time callback attempts. Only the state digest is stored. */
export const authAttempts = pgTable('auth_attempts', {
  stateHash: varchar('state_hash', { length: 64 }).primaryKey(),
  requestedKind: accountKind('requested_kind').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  consumedAt: timestamp('consumed_at', { withTimezone: true }),
})

/** Bank consent metadata. */
export const connections = pgTable('connections', {
  id: uuid('id').defaultRandom().primaryKey(),
  sessionId: text('session_id').notNull(),
  requestedKind: accountKind('requested_kind').notNull(),
  validUntil: timestamp('valid_until', { withTimezone: true }).notNull(),
  status: connectionStatus('status').notNull().default('active'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
})

/** Stable accounts, independent of the current bank session. */
export const accounts = pgTable('accounts', {
  id: uuid('id').defaultRandom().primaryKey(),
  identificationHash: text('identification_hash').notNull().unique(),
  connectionId: uuid('connection_id').notNull().references(() => connections.id),
  uid: text('uid').notNull(),
  kind: accountKind('kind').notNull(),
  kindSetByOwner: boolean('kind_set_by_owner').notNull().default(false),
  ibanLast4: varchar('iban_last4', { length: 4 }),
  currency: varchar('currency', { length: 3 }),
  product: text('product'),
  cashAccountType: text('cash_account_type'),
  lastBookedSyncAt: timestamp('last_booked_sync_at', { withTimezone: true }),
  needsFullHistory: boolean('needs_full_history').notNull().default(true),
})

/** Normalized operations with masked text and a stable key for booked rows. */
export const transactions = pgTable('transactions', {
  id: uuid('id').defaultRandom().primaryKey(),
  accountId: uuid('account_id').notNull().references(() => accounts.id),
  source: transactionSource('source').notNull(),
  status: transactionStatus('status').notNull(),
  pendingUnverified: boolean('pending_unverified').notNull().default(false),
  dedupKey: varchar('dedup_key', { length: 64 }),
  entryReference: text('entry_reference'),
  amountCents: bigint('amount_cents', { mode: 'number' }).notNull(),
  currency: varchar('currency', { length: 3 }).notNull(),
  direction: transactionDirection('direction').notNull(),
  bookingDate: date('booking_date', { mode: 'date' }),
  transactionDate: date('transaction_date', { mode: 'date' }),
  valueDate: date('value_date', { mode: 'date' }),
  effectiveDate: date('effective_date', { mode: 'date' }).notNull(),
  label: text('label'),
  counterparty: text('counterparty'),
  bankCode: text('bank_code'),
  firstSeenAt: timestamp('first_seen_at', { withTimezone: true }).notNull(),
}, (table) => [
  uniqueIndex('transactions_booked_key').on(table.accountId, table.dedupKey).where(sql`${table.status} = 'booked'`),
  index('transactions_account_status_date').on(table.accountId, table.status, table.effectiveDate),
  check('transactions_status_dedup_key', sql`(${table.status} = 'booked') = (${table.dedupKey} is not null)`),
  check('transactions_safe_amount_cents', sql`${table.amountCents} between 0 and 9007199254740991`),
])

/** Sync progress and safe diagnostics per account. */
export const syncRuns = pgTable('sync_runs', {
  id: uuid('id').defaultRandom().primaryKey(),
  accountId: uuid('account_id').notNull().references(() => accounts.id),
  status: syncStatus('status').notNull(),
  strategy: syncStrategy('strategy').notNull(),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
  pages: integer('pages'),
  received: integer('received'),
  inserted: integer('inserted'),
  alreadyKnown: integer('already_known'),
  repeatedInFetch: integer('repeated_in_fetch'),
  pending: integer('pending'),
  ignoredByStatus: jsonb('ignored_by_status').$type<Readonly<Record<IgnoredBankStatus, number>>>(),
  unreadable: integer('unreadable'),
  errorCode: text('error_code'),
}, (table) => [
  uniqueIndex('sync_runs_one_running').on(table.accountId).where(sql`${table.status} = 'running'`),
])
