import { hasConflictingIncomeLink } from '@/features/bank-sync/infrastructure/database/has-conflicting-income-link.server'
import { count, desc, eq, sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { TRANSACTIONS_PER_PAGE, type AccountObservations, type BankDashboardRepository } from '@/features/bank-sync/application/ports/bank-dashboard.repository'
import { accounts, connections, syncRuns, transactions } from '@/shared/database/bank-sync-schema.server'
import { databaseOperation } from '@/shared/database/database-operation.server'

const FIRST_PAGE = 1
const FULL_HISTORY_WINDOW_MS = 60 * 60 * 1000
// ISO 20022 card families, with optional domain and subfamily.
const CARD_CODE_PATTERN = '^(PMNT[/ :.-])?(CCRD|MCRD)([/ :.-]|$)'
const CARD_LABEL_PATTERN = '(^|[^[:alnum:]])(CB|CARTE|CARD)([^[:alnum:]]|$)'
const CARD_CODE_MATCH = sql`coalesce(${transactions.bankCode} ~* ${CARD_CODE_PATTERN}, false)`
const CARD_LABEL_MATCH = sql`not ${CARD_CODE_MATCH} and ${transactions.label} ~* ${CARD_LABEL_PATTERN}`
const BOOKED = sql`${transactions.status} = 'booked'`
const BOOKED_DATE = sql`coalesce(${transactions.bookingDate}, ${transactions.effectiveDate})`
const OLDEST_BOOKED = sql`min(${BOOKED_DATE}) filter (where ${BOOKED})`
const NEWEST_BOOKED = sql`max(${BOOKED_DATE}) filter (where ${BOOKED})`

/** Reads dashboard projections and saves account classifications in PostgreSQL. */
export class DrizzleBankDashboardRepository implements BankDashboardRepository {
  /** @param db The PostgreSQL database handle. */
  constructor(private readonly db: NodePgDatabase) {}

  /** @inheritdoc */
  read({ query, now, staleBefore }: Parameters<BankDashboardRepository['read']>[0]) {
    return databaseOperation(() => this.db.transaction(async (tx) => {
      const accountRows = await tx.select({
        id: accounts.id,
        kind: accounts.kind,
        kindSetByOwner: accounts.kindSetByOwner,
        ibanLast4: accounts.ibanLast4,
        cashAccountType: accounts.cashAccountType,
        product: accounts.product,
        validUntil: connections.validUntil,
        connectionStatus: connections.status,
        authorizedAt: connections.createdAt,
        needsFullHistory: accounts.needsFullHistory,
        sharedConnection: sql<boolean>`count(*) over (partition by ${accounts.connectionId}) > 1`,
      }).from(accounts).innerJoin(connections, eq(connections.id, accounts.connectionId))
        .orderBy(accounts.kind, accounts.ibanLast4, accounts.id)

      const latestRuns = await tx.selectDistinctOn([syncRuns.accountId], {
        accountId: syncRuns.accountId,
        status: syncRuns.status,
        startedAt: syncRuns.startedAt,
        finishedAt: syncRuns.finishedAt,
        pages: syncRuns.pages,
        received: syncRuns.received,
        inserted: syncRuns.inserted,
        alreadyKnown: syncRuns.alreadyKnown,
        repeatedInFetch: syncRuns.repeatedInFetch,
        pending: syncRuns.pending,
        unreadable: syncRuns.unreadable,
        errorCode: syncRuns.errorCode,
      }).from(syncRuns).orderBy(syncRuns.accountId, desc(syncRuns.startedAt), desc(syncRuns.id))

      const latestCompleted = await tx.selectDistinctOn([syncRuns.accountId], {
        accountId: syncRuns.accountId,
        ignoredByStatus: syncRuns.ignoredByStatus,
      }).from(syncRuns).where(eq(syncRuns.status, 'succeeded'))
        .orderBy(syncRuns.accountId, desc(syncRuns.startedAt), desc(syncRuns.id))

      const latestFullRuns = await tx.selectDistinctOn([syncRuns.accountId], {
        accountId: syncRuns.accountId,
        startedAt: syncRuns.startedAt,
        finishedAt: syncRuns.finishedAt,
      }).from(syncRuns).where(sql`${syncRuns.status} = 'succeeded' and ${syncRuns.strategy} = 'longest'`)
        .orderBy(syncRuns.accountId, desc(syncRuns.startedAt), desc(syncRuns.id))

      const totals = await tx.select({
        accountId: transactions.accountId,
        oldestBookedDate: sql<Date | null>`${OLDEST_BOOKED}`.mapWith(transactions.effectiveDate),
        newestBookedDate: sql<Date | null>`${NEWEST_BOOKED}`.mapWith(transactions.effectiveDate),
        historyDays: sql<number | null>`(${NEWEST_BOOKED}) - (${OLDEST_BOOKED})`.mapWith(Number),
        booked: sql<number>`count(*) filter (where ${BOOKED})`.mapWith(Number),
        pending: sql<number>`count(*) filter (where ${transactions.status} = 'pending')`.mapWith(Number),
        withLabel: count(transactions.label),
        withCounterparty: count(transactions.counterparty),
        withReference: count(transactions.entryReference),
        cardByCode: sql<number>`count(*) filter (where ${CARD_CODE_MATCH})`.mapWith(Number),
        cardByLabel: sql<number>`count(*) filter (where ${CARD_LABEL_MATCH})`.mapWith(Number),
      }).from(transactions).groupBy(transactions.accountId)

      const duplicates = tx.select({ accountId: transactions.accountId }).from(transactions)
        .where(sql`${transactions.entryReference} is not null`)
        .groupBy(transactions.accountId, transactions.entryReference)
        .having(sql`count(*) > 1`).as('reused_references')
      const repeated = await tx.select({ accountId: duplicates.accountId, total: count() })
        .from(duplicates).groupBy(duplicates.accountId)

      const repeatedByAccount = new Map(repeated.map(({ accountId, total }) => [accountId, total]))
      const observationsByAccount = new Map<string, AccountObservations>()
      let transactionCount = 0
      for (const { accountId, ...observations } of totals) {
        observationsByAccount.set(accountId, { ...observations, repeatedReferences: repeatedByAccount.get(accountId) ?? 0 })
        if (query.account === undefined || query.account === accountId) {
          transactionCount += observations.booked + observations.pending
        }
      }

      const pageCount = Math.max(FIRST_PAGE, Math.ceil(transactionCount / TRANSACTIONS_PER_PAGE))
      const page = Math.min(query.page, pageCount)
      const pageRows = await tx.select({
        id: transactions.id,
        accountId: transactions.accountId,
        status: transactions.status,
        effectiveDate: transactions.effectiveDate,
        label: transactions.label,
        counterparty: transactions.counterparty,
        amountCents: transactions.amountCents,
        currency: transactions.currency,
        direction: transactions.direction,
      }).from(transactions).where(query.account === undefined ? undefined : eq(transactions.accountId, query.account))
        .orderBy(desc(transactions.effectiveDate), desc(transactions.firstSeenAt), desc(transactions.id))
        .limit(TRANSACTIONS_PER_PAGE).offset((page - FIRST_PAGE) * TRANSACTIONS_PER_PAGE)

      const runsByAccount = new Map(latestRuns.map(({ accountId, ...run }) => [accountId, run]))
      const ignoredByAccount = new Map(latestCompleted.map(({ accountId, ignoredByStatus }) => [accountId, ignoredByStatus]))
      const fullRunsByAccount = new Map(latestFullRuns.map((run) => [run.accountId, run]))
      return {
        accounts: accountRows.map(({ connectionStatus, authorizedAt, needsFullHistory, ...account }) => {
          const run = runsByAccount.get(account.id) ?? null
          const stale = run?.status === 'running' && run.startedAt < staleBefore
          const fullRun = fullRunsByAccount.get(account.id)
          const deadline = authorizedAt.getTime() + FULL_HISTORY_WINDOW_MS
          const timely = !needsFullHistory && fullRun?.finishedAt != null && fullRun.startedAt >= authorizedAt
            && fullRun.finishedAt.getTime() <= deadline
          const accessActive = connectionStatus === 'active' && account.validUntil > now
          const awaiting = needsFullHistory && accessActive && now.getTime() < deadline
          return {
            ...account,
            accessActive,
            historyStatus: timely ? 'timely' as const : awaiting ? 'awaiting' as const : 'inconclusive' as const,
            lastRun: stale ? { ...run, status: 'interrupted' as const } : run,
            ignoredByStatus: ignoredByAccount.get(account.id) ?? null,
            observations: observationsByAccount.get(account.id) ?? null,
          }
        }),
        transactions: pageRows,
        page,
        pageCount,
      }
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' }))
  }

  /** @inheritdoc */
  correctKind({ accountId, kind }: Parameters<BankDashboardRepository['correctKind']>[0]) {
    return databaseOperation(() => this.db.transaction(async (tx) => {
      const [account] = await tx.select({ kind: accounts.kind }).from(accounts)
        .where(eq(accounts.id, accountId)).for('update')
      if (!account) {
        return 'not-found' as const
      }
      if (account.kind !== kind && await hasConflictingIncomeLink({ db: tx, accountId, kind })) {
        return 'linked-income' as const
      }
      await tx.update(accounts).set({ kind, kindSetByOwner: true }).where(eq(accounts.id, accountId))
      return 'updated' as const
    }))
  }
}
