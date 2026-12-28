import { useEffect, useState, type ReactNode } from 'react'
import { BankActionButton } from '@/features/bank-sync/presentation/bank-action-button'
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
  unavailable: ReactNode
}) {
  const { dashboard, query, setQuery } = props
  const accounts = new Map(dashboard.accounts.map((account) => [account.id, bankAccountName(account)]))
  const { page, pageCount } = dashboard
  const [open, setOpen] = useState(query.account !== undefined || query.page > FIRST_PAGE)

  useEffect(() => {
    if (query.account !== undefined || query.page > FIRST_PAGE) {
      setOpen(true)
    }
  }, [query.account, query.page])
  return (
    <section className="section" aria-labelledby="transactions-title">
      <h2 id="transactions-title">Historique des opérations</h2>
      <details className="bank-history" open={open} onToggle={(event) => { setOpen(event.currentTarget.open) }}>
        <summary>Voir tout l’historique</summary>
        <div className="section">
          <label className="account-filter">
            Filtrer par compte
            <select value={query.account ?? ''} onChange={(event) => setQuery({ account: event.currentTarget.value || undefined, page: FIRST_PAGE })}>
              <option value="">Tous les comptes</option>
              {query.account && !accounts.has(query.account) && <option value={query.account}>Compte indisponible</option>}
              {Array.from(accounts, ([id, name]) => <option value={id} key={id}>{name}</option>)}
            </select>
          </label>
          {props.unavailable ?? (dashboard.transactions.length
            ? <ul className="panel transactions">
                {dashboard.transactions.map((transaction) => (
                  <li key={transaction.id}>
                    <span className="transaction-date">{bankDate(transaction.effectiveDate)}</span>
                    <div>
                      <strong>{transaction.label || transaction.counterparty || 'Opération sans libellé'}</strong>
                      {transaction.counterparty && transaction.label && <span className="transaction-secondary">{transaction.counterparty}</span>}
                      <span className="transaction-secondary">{accounts.get(transaction.accountId)}</span>
                    </div>
                    <div className="transaction-value">
                      <strong>{bankAmount(transaction)}</strong>
                      {transaction.status === 'pending' && <span className="transaction-secondary">En attente</span>}
                    </div>
                  </li>
                ))}
              </ul>
            : <p>Aucune opération. Synchronisez un compte ou modifiez le filtre.</p>)}
          {!props.unavailable && pageCount > FIRST_PAGE && (
            <nav className="pagination" aria-label="Pages de l’historique">
              <BankActionButton type="button" disabled={page <= FIRST_PAGE} onClick={() => setQuery({ ...query, page: page - 1 })}>Précédente</BankActionButton>
              <span>Page {page} sur {pageCount}</span>
              <BankActionButton type="button" disabled={page >= pageCount} onClick={() => setQuery({ ...query, page: page + 1 })}>Suivante</BankActionButton>
            </nav>
          )}
        </div>
      </details>
    </section>
  )
}
