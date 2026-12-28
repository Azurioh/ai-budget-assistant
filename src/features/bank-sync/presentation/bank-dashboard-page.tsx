import { PageAmount } from '@/shared/ui/page-amount'
import type { ReactNode } from 'react'
import { BankActionButton } from '@/features/bank-sync/presentation/bank-action-button'
import type { BankDashboard, DashboardQuery } from '@/features/bank-sync/application/ports/bank-dashboard.repository'
import { BankAccountDetails } from '@/features/bank-sync/presentation/bank-account-card'
import { bankAccountName } from '@/features/bank-sync/presentation/bank-display'
import { BANK_DATA_UNAVAILABLE } from '@/features/bank-sync/presentation/bank-dashboard-messages'
import { BankTransactions } from '@/features/bank-sync/presentation/bank-transactions'
import type { useBankDashboard } from '@/features/bank-sync/presentation/use-bank-dashboard'

type PageProps = ReturnType<typeof useBankDashboard> & {
  dashboard: BankDashboard | null
  bankReadFailed?: boolean
  historyAvailable: boolean
  query: DashboardQuery
  setQuery: (query: DashboardQuery) => void
  amount?: string
  amountNote?: string
  primaryBalance?: ReactNode
  balance?: (accountId: string, first: boolean) => ReactNode
  historicalLinks?: (accountId: string) => ReactNode
  savings?: ReactNode
  monthlyOperations?: ReactNode
  feedback?: ReactNode
  authorizationNotice?: string
  writesDisabled?: boolean
}

/** @param props Owner dashboard view model and URL navigation.
 * @returns The account cards, observations and current transaction page.
 */
export function BankDashboardPage(props: PageProps) {
  const { dashboard, action, notice } = props
  const busy = action !== null || props.writesDisabled === true
  const hasAccounts = dashboard !== null && dashboard.accounts.length > 0
  return (
    <main className="bank-page">
      <PageAmount title="Comptes" amount={props.amount}>
        {props.amountNote && <p>{props.amountNote}</p>}
      </PageAmount>
      <div className="page-status" role="status">
        {props.isSyncing && <p>Synchronisation en cours. La page s’actualise toutes les 3 secondes.</p>}
        {props.authorizationNotice && <p>{props.authorizationNotice}</p>}
        {notice && !notice.accountId && <p>{notice.text}</p>}
      </div>
      {dashboard && props.bankReadFailed && <div className="page-status">
        <p role="alert">Impossible d’actualiser les données bancaires. Les données affichées peuvent être périmées.</p>
        <BankActionButton type="button" disabled={action !== null} onClick={props.retryRead}>
          {action?.type === 'refresh' ? 'Nouvelle tentative…' : 'Réessayer les données bancaires'}
        </BankActionButton>
      </div>}
      {dashboard ? (
        <div className="bank-columns">
          <div className="bank-account-stack">
            {props.primaryBalance && <div className="bank-primary-action">{props.primaryBalance}</div>}
            {hasAccounts && <section className="section panel" aria-labelledby="accounts-title">
              <h2 id="accounts-title">Comptes courants</h2>
              <div className="accounts">
                {dashboard.accounts.map((account, index) => (
                  <article className="account" key={account.id}>
                    <h3>{bankAccountName(account)}</h3>
                    {props.balance?.(account.id, index === 0)}
                  </article>
                ))}
              </div>
            </section>}
            {!hasAccounts && <div className="connect-actions">
              <BankActionButton primary type="button" disabled={busy}
                onClick={() => props.connect('personal')}>Connecter un compte personnel</BankActionButton>
              <BankActionButton quiet type="button" disabled={busy}
                onClick={() => props.connect('professional')}>Connecter un compte professionnel</BankActionButton>
            </div>}
            {props.savings}
          </div>
          <div className="bank-operation-stack">
            {props.monthlyOperations}
            {hasAccounts && <section className="section bank-access" aria-labelledby="bank-access-title">
              <h2 id="bank-access-title">Synchronisation et accès bancaire</h2>
              {dashboard.accounts.map((account) => (
                <BankAccountDetails key={account.id} account={account}
                  historicalLinks={props.historicalLinks?.(account.id)}
                  busy={busy}
                  syncing={action?.type === 'sync' && action.accountId === account.id}
                  saving={action?.type === 'correct' && action.accountId === account.id}
                  notice={notice?.accountId === account.id ? notice.text : undefined}
                  connect={props.connect} sync={props.sync} correct={props.correct} />
              ))}
            </section>}
            {hasAccounts && <div className="connect-actions">
              <BankActionButton quiet type="button" disabled={busy}
                onClick={() => props.connect('personal')}>Connecter un compte personnel</BankActionButton>
              <BankActionButton quiet type="button" disabled={busy}
                onClick={() => props.connect('professional')}>Connecter un compte professionnel</BankActionButton>
            </div>}
            {action?.type === 'connect' && <p role="status">Ouverture de l’autorisation bancaire…</p>}
            <BankTransactions dashboard={dashboard} query={props.query} setQuery={props.setQuery}
              unavailable={props.historyAvailable ? null : <div>
                <p role="alert">{BANK_DATA_UNAVAILABLE}</p>
                {!props.bankReadFailed && <BankActionButton type="button" disabled={action !== null} onClick={props.retryRead}>Réessayer</BankActionButton>}
              </div>} />
          </div>
        </div>
      ) : (
        <section className="section" aria-label="Données bancaires indisponibles">
          <p role="alert">{BANK_DATA_UNAVAILABLE}</p>
          <BankActionButton type="button" disabled={action !== null} onClick={props.retryRead}>{action ? 'Nouvelle tentative…' : 'Réessayer'}</BankActionButton>
        </section>
      )}
      {props.feedback}
    </main>
  )
}
