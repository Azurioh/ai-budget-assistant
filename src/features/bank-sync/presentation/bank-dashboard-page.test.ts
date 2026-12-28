import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import type { DashboardAccount, DashboardTransaction } from '@/features/bank-sync/application/ports/bank-dashboard.repository'
import { BankDashboardPage } from '@/features/bank-sync/presentation/bank-dashboard-page'
import { SYNC_DATE } from '@/features/bank-sync/infrastructure/memory/bank-fixtures'

const HOSTILE_LABEL = '<script>alert("fictional")</script>'
const ACCOUNT: DashboardAccount = {
  id: '95b23108-9863-42d2-baa5-95e3d3dd0ed0', kind: 'personal', kindSetByOwner: false, ibanLast4: '1234',
  cashAccountType: 'CACC', product: 'Fictional current account', validUntil: SYNC_DATE, accessActive: true,
  lastRun: null, ignoredByStatus: null, observations: null, sharedConnection: false, historyStatus: 'timely',
}
const TRANSACTION: DashboardTransaction = {
  id: 'f14588d2-8e06-4751-84e8-1de92848a5ba', accountId: ACCOUNT.id, status: 'pending', effectiveDate: SYNC_DATE,
  label: HOSTILE_LABEL, counterparty: null, amountCents: 935, currency: 'EUR', direction: 'debit',
}

it('escapes bank labels and shows pending status, signed amounts, coverage and card guesses', () => {
  const account = {
    ...ACCOUNT,
    lastRun: {
      status: 'failed' as const, startedAt: SYNC_DATE, finishedAt: SYNC_DATE, errorCode: 'ASPSP_TIMEOUT',
      pages: null, received: null, inserted: null, alreadyKnown: null, repeatedInFetch: null, pending: null, unreadable: null,
    },
    observations: {
      oldestBookedDate: SYNC_DATE, newestBookedDate: SYNC_DATE, historyDays: 0, booked: 1, pending: 1,
      withLabel: 2, withCounterparty: 1, withReference: 0, repeatedReferences: 0, cardByCode: 0, cardByLabel: 1,
    },
  }
  const html = renderToStaticMarkup(createElement(BankDashboardPage, {
    result: { ok: true, syncing: false, dashboard: { accounts: [account], transactions: [TRANSACTION], page: 2, pageCount: 3 } },
    action: null, notice: null, isSyncing: false, query: { account: ACCOUNT.id, page: 2 },
    connect: vi.fn(), sync: vi.fn(), correct: vi.fn(), retryRead: vi.fn(), setQuery: vi.fn(),
  }))
  expect(html).toContain('&lt;script&gt;alert(&quot;fictional&quot;)&lt;/script&gt;')
  expect(html).not.toContain('<script>')
  expect(html).toContain('−9.35 EUR')
  expect(html).toContain('>Pending<')
  expect(html).toContain('<dt>Pending</dt><dd>1</dd>')
  expect(html).toContain('50% (1/2)')
  expect(html).toContain('1 by label (guess)')
  expect(html).toContain('Retry sync')
  expect(html).toContain('The bank took too long to respond.')
  expect(html).toContain('Page 2 of 3')
})

it('shows card evidence as unknown before the account has any operations', () => {
  const html = renderToStaticMarkup(createElement(BankDashboardPage, {
    result: { ok: true, syncing: false, dashboard: { accounts: [ACCOUNT], transactions: [], page: 1, pageCount: 1 } },
    action: null, notice: null, isSyncing: false, query: { page: 1 },
    connect: vi.fn(), sync: vi.fn(), correct: vi.fn(), retryRead: vi.fn(), setQuery: vi.fn(),
  }))
  expect(html).toContain('<dt>Card operations</dt><dd>Not known yet</dd>')
})

it('shows shared consent and inconclusive history', () => {
  const account = { ...ACCOUNT, sharedConnection: true, historyStatus: 'inconclusive' as const }
  const html = renderToStaticMarkup(createElement(BankDashboardPage, {
    result: { ok: true, syncing: false, dashboard: {
      accounts: [account], transactions: [], page: 1, pageCount: 1,
    } },
    action: null, notice: null, isSyncing: false, query: { page: 1 },
    connect: vi.fn(), sync: vi.fn(), correct: vi.fn(), retryRead: vi.fn(), setQuery: vi.fn(),
  }))
  expect(html).toContain('Shares a bank connection with another account.')
  expect(html).toContain('Inconclusive. Reconnect this account to measure history depth.')
})

it('tells the owner how to recover from the bank rejecting the PSU headers', () => {
  const account: DashboardAccount = {
    ...ACCOUNT,
    lastRun: {
      status: 'failed', startedAt: SYNC_DATE, finishedAt: SYNC_DATE, errorCode: 'PSU_HEADER_NOT_PROVIDED',
      pages: null, received: null, inserted: null, alreadyKnown: null, repeatedInFetch: null, pending: null, unreadable: null,
    },
  }
  const html = renderToStaticMarkup(createElement(BankDashboardPage, {
    result: { ok: true, syncing: false, dashboard: { accounts: [account], transactions: [], page: 1, pageCount: 1 } },
    action: null, notice: null, isSyncing: false, query: { page: 1 },
    connect: vi.fn(), sync: vi.fn(), correct: vi.fn(), retryRead: vi.fn(), setQuery: vi.fn(),
  }))
  expect(html).toContain('Remove the BANK_PSU_IP setting and restart the app.')
})
