import type { BankDashboard, DashboardQuery } from '@/features/bank-sync/application/ports/bank-dashboard.repository'
import { bankAccountName, bankAmount, bankDate } from '@/features/bank-sync/presentation/bank-display'

const FIRST_PAGE = 1

/** @param props The dashboard result, current URL selection and URL update.
 * @returns The account filter, current transaction page and pagination controls.
 */
export function BankTransactions(props: {
  dashboard: BankDashboard
  query: DashboardQuery
  setQuery: (query: DashboardQuery) => void
}) {
  const { dashboard, query, setQuery } = props
  const accounts = new Map(dashboard.accounts.map((account) => [account.id, bankAccountName(account)]))
  const { page, pageCount } = dashboard
  return (
    <section className="section" aria-labelledby="transactions-title">
      <h2 id="transactions-title">Transactions</h2>
      <label className="account-filter">
        Filter by account
        <select value={query.account ?? ''} onChange={(event) => setQuery({ account: event.currentTarget.value || undefined, page: FIRST_PAGE })}>
          <option value="">All accounts</option>
          {query.account && !accounts.has(query.account) && <option value={query.account}>Unavailable account</option>}
          {Array.from(accounts, ([id, name]) => <option value={id} key={id}>{name}</option>)}
        </select>
      </label>
      {dashboard.transactions.length
        ? <ul className="panel transactions">
            {dashboard.transactions.map((transaction) => (
              <li key={transaction.id}>
                <span className="transaction-date">{bankDate(transaction.effectiveDate)}</span>
                <div>
                  <strong>{transaction.label || transaction.counterparty || 'Unlabelled transaction'}</strong>
                  {transaction.counterparty && transaction.label && <span className="transaction-secondary">{transaction.counterparty}</span>}
                  <span className="transaction-secondary">{accounts.get(transaction.accountId)}</span>
                </div>
                <div className="transaction-value">
                  <strong>{bankAmount(transaction)}</strong>
                  {transaction.status === 'pending' && <span className="transaction-secondary">{transaction.pendingUnverified ? 'Pending · Not verified by this sync' : 'Pending'}</span>}
                </div>
              </li>
            ))}
          </ul>
        : <p>No transactions in this view. Sync an account or change the account filter.</p>}
      {pageCount > FIRST_PAGE && (
        <nav className="pagination" aria-label="Transaction pages">
          <button type="button" disabled={page <= FIRST_PAGE} onClick={() => setQuery({ ...query, page: page - 1 })}>Previous</button>
          <span>Page {page} of {pageCount}</span>
          <button type="button" disabled={page >= pageCount} onClick={() => setQuery({ ...query, page: page + 1 })}>Next</button>
        </nav>
      )}
    </section>
  )
}
