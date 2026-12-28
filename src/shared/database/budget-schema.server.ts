import { sql } from 'drizzle-orm'
import { boolean, check, date, index, integer, jsonb, pgEnum, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core'
import { accountKind, accounts, transactions } from '@/shared/database/bank-sync-schema.server'

/** Legal activity values for the contribution schedule. */
export const budgetActivity = pgEnum('budget_activity', ['bnc', 'cipav', 'bic-services', 'sales'])
/** Certainty values for typed income. */
export const incomeCertainty = pgEnum('income_certainty', ['sure', 'probable', 'uncertain'])
/** Treatments an owner can set on a bank operation. */
export const operationTreatment = pgEnum('operation_treatment', [
  'spending', 'own-account', 'savings', 'contribution-payment', 'refund', 'not-counted',
])

/** Monthly budget settings. */
export const budgetMonths = pgTable('budget_months', {
  month: date('month').primaryKey(),
  activity: budgetActivity('activity').notNull(),
  incomeTaxIncluded: boolean('income_tax_included').notNull(),
  plannedSavingsCents: integer('planned_savings_cents').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
}, (table) => [
  check('budget_month_first_day', sql`extract(day from ${table.month}) = 1`),
  check('budget_month_savings_range', sql`${table.plannedSavingsCents} between 0 and 1000000000`),
])

/** Typed income, whose date and amount survive loss of its link. */
export const incomes = pgTable('incomes', {
  id: uuid('id').defaultRandom().primaryKey(),
  source: varchar('source', { length: 120 }).notNull(),
  amountCents: integer('amount_cents').notNull(),
  accountKind: accountKind('account_kind').notNull(),
  certainty: incomeCertainty('certainty').notNull(),
  expectedOn: date('expected_on').notNull(),
  receivedOn: date('received_on'),
  transactionId: uuid('transaction_id').unique().references(() => transactions.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
}, (table) => [
  index('incomes_expected_on').on(table.expectedOn),
  check('incomes_amount_range', sql`${table.amountCents} between 1 and 1000000000`),
  check('incomes_nonempty_source', sql`length(trim(${table.source})) > 0`),
  check('incomes_received_sure', sql`${table.receivedOn} is null or ${table.certainty} = 'sure'`),
  check('incomes_linked_received', sql`${table.transactionId} is null or ${table.receivedOn} is not null`),
])

/** A charge stored for one month. */
export const fixedCharges = pgTable('fixed_charges', {
  id: uuid('id').defaultRandom().primaryKey(),
  month: date('month').notNull().references(() => budgetMonths.month),
  name: varchar('name', { length: 120 }).notNull(),
  amountCents: integer('amount_cents').notNull(),
  day: integer('day').notNull(),
  paidOn: date('paid_on'),
  transactionId: uuid('transaction_id').unique().references(() => transactions.id, { onDelete: 'set null' }),
}, (table) => [
  index('fixed_charges_month').on(table.month),
  check('fixed_charges_amount_range', sql`${table.amountCents} between 1 and 1000000000`),
  check('fixed_charges_day_range', sql`${table.day} between 1 and 31`),
  check('fixed_charges_nonempty_name', sql`length(trim(${table.name})) > 0`),
  check('fixed_charges_linked_paid', sql`${table.transactionId} is null or ${table.paidOn} is not null`),
])

/** Manually tracked savings accounts. */
export const savingsAccounts = pgTable('savings_accounts', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: varchar('name', { length: 120 }).notNull(),
  balanceCents: integer('balance_cents').notNull(),
  balanceUpdatedOn: date('balance_updated_on').notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
}, (table) => [
  check('savings_accounts_balance_range', sql`${table.balanceCents} between 0 and 1000000000`),
  check('savings_accounts_nonempty_name', sql`length(trim(${table.name})) > 0`),
])

/** Answers and treatment overrides for stable bank operations. */
export const operationCorrections = pgTable('operation_corrections', {
  transactionId: uuid('transaction_id').primaryKey().references(() => transactions.id, { onDelete: 'cascade' }),
  treatment: operationTreatment('treatment').notNull(),
  savingsAccountId: uuid('savings_account_id').references(() => savingsAccounts.id),
  answeredAt: timestamp('answered_at', { withTimezone: true }).notNull(),
}, (table) => [
  check('operation_corrections_savings_account', sql`(${table.treatment} = 'savings') = (${table.savingsAccountId} is not null)`),
])

/** Current-account balance references, removed with the bank accounts. */
export const accountBalances = pgTable('account_balances', {
  accountId: uuid('account_id').primaryKey().references(() => accounts.id, { onDelete: 'cascade' }),
  balanceCents: integer('balance_cents').notNull(),
  typedAt: timestamp('typed_at', { withTimezone: true }).notNull(),
  referenceSyncAt: timestamp('reference_sync_at', { withTimezone: true }).notNull(),
}, (table) => [
  check('account_balances_amount_range', sql`${table.balanceCents} between -1000000000 and 1000000000`),
  check('account_balances_reference_order', sql`${table.referenceSyncAt} <= ${table.typedAt}`),
])

type CreatedIncome = Omit<typeof incomes.$inferSelect, 'createdAt'> & { createdAt: string }
type CreatedSavings = Omit<typeof savingsAccounts.$inferSelect, 'deletedAt'> & { deletedAt: null }
type SavedCorrection = Omit<typeof operationCorrections.$inferSelect, 'answeredAt'> & { answeredAt: string }

/** Committed budget revisions and optional data for exact creation replay or carry undo. */
export const budgetRevisions = pgTable('budget_revisions', {
  revision: integer('revision').primaryKey(),
  correctionUndo: jsonb('correction_undo').$type<{ transactionId: string; savingsId: string | null; previous: SavedCorrection | null }>(),
  carry: jsonb('carry').$type<{ id: string; expectedOn: string }>(),
  creationKey: uuid('creation_key').unique(),
  creation: jsonb('creation').$type<{
    contentDigest: string
    month: string
    record: CreatedIncome | typeof fixedCharges.$inferSelect | CreatedSavings
    contributionDeltaCents?: number
    previousCorrection?: SavedCorrection | null
  }>(),
}, (table) => [
  check('budget_revision_positive', sql`${table.revision} > 0`),
  check('budget_revision_creation_pair', sql`(${table.creationKey} is null) = (${table.creation} is null)`),
])
