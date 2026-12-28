import type { DashboardQuery } from '@/features/bank-sync/application/ports/bank-dashboard.repository'
import { BankAccountCard } from '@/features/bank-sync/presentation/bank-account-card'
import { BANK_DATA_UNAVAILABLE } from '@/features/bank-sync/presentation/bank-dashboard-messages'
import { BankTransactions } from '@/features/bank-sync/presentation/bank-transactions'
import type { useBankDashboard } from '@/features/bank-sync/presentation/use-bank-dashboard'

type PageProps = ReturnType<typeof useBankDashboard> & { query: DashboardQuery; setQuery: (query: DashboardQuery) => void }

/** @param props Owner dashboard view model and URL navigation.
 * @returns The account cards, observations and current transaction page.
 */
export function BankDashboardPage(props: PageProps) {
  const { result, action, notice } = props
  return (
    <main>
      <header className="page-heading">
        <h1>Budget assistant</h1>
        <p>Bank accounts and transactions</p>
      </header>
      <div role="status">
        {props.isSyncing && <p>Sync in progress. This page refreshes every 3 seconds.</p>}
        {notice && !notice.accountId && <p>{notice.text}</p>}
      </div>
      {result.ok ? (
        <>
          <section className="section" aria-labelledby="accounts-title">
            <h2 id="accounts-title">Accounts</h2>
            <div className="connect-actions">
              <button className="primary" type="button" disabled={action !== null} onClick={() => props.connect('personal')}>Connect personal account</button>
              <button type="button" disabled={action !== null} onClick={() => props.connect('professional')}>Connect professional account</button>
            </div>
            {action?.type === 'connect' && <p role="status">Opening bank consent…</p>}
            {result.dashboard.accounts.length === 0 && <p>Connect an account to see its transactions and history.</p>}
            <div className="accounts">
              {result.dashboard.accounts.map((account) => (
                <BankAccountCard
                  key={account.id}
                  account={account}
                  busy={action !== null}
                  syncing={action?.type === 'sync' && action.accountId === account.id}
                  saving={action?.type === 'correct' && action.accountId === account.id}
                  notice={notice?.accountId === account.id ? notice.text : undefined}
                  connect={props.connect}
                  sync={props.sync}
                  correct={props.correct}
                />
              ))}
            </div>
          </section>
          <BankTransactions dashboard={result.dashboard} query={props.query} setQuery={props.setQuery} />
        </>
      ) : (
        <section className="section panel" aria-label="Bank data unavailable">
          <p role="alert">{BANK_DATA_UNAVAILABLE}</p>
          <button type="button" disabled={action !== null} onClick={props.retryRead}>{action ? 'Retrying…' : 'Try again'}</button>
        </section>
      )}
    </main>
  )
}
