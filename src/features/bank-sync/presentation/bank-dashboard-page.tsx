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
  balance?: (accountId: string) => ReactNode
  historicalLinks?: (accountId: string) => ReactNode
  classify?: ReactNode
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
      <PageAmount title="Comptes" amount={props.amount} actions={props.primaryBalance}>
        {props.amountNote && <p>{props.amountNote}</p>}
      </PageAmount>
      <div className="panel page-status" role="status">
        {props.isSyncing && <p>Synchronisation en cours. La page s’actualise toutes les 3 secondes.</p>}
        {props.authorizationNotice && <p>{props.authorizationNotice}</p>}
        {notice && !notice.accountId && <p>{notice.text}</p>}
      </div>
      {dashboard && props.bankReadFailed && <div className="panel page-status">
        <p role="alert">Impossible d’actualiser les données bancaires. Les données affichées peuvent être périmées.</p>
        <BankActionButton type="button" disabled={action !== null} onClick={props.retryRead}>
          {action?.type === 'refresh' ? 'Nouvelle tentative…' : 'Réessayer les données bancaires'}
        </BankActionButton>
      </div>}
      {dashboard ? <>
        <div className="budget-columns">
          <div className="budget-column bank-account-stack">
            {props.classify}
            <section className="section panel panel-main" aria-labelledby="accounts-title">
              <h2 id="accounts-title">Comptes courants</h2>
              {hasAccounts ? <div className="accounts">
                {dashboard.accounts.map((account) => (
                  <article className="account" key={account.id}>
                    <h3>{bankAccountName(account)}</h3>
                    {props.balance?.(account.id)}
                  </article>
                ))}
              </div> : <p className="budget-subtle">Aucun compte courant connecté.</p>}
            </section>
            {props.savings}
          </div>
          {props.monthlyOperations}
        </div>
        <div className="budget-columns bank-services">
          <section className="section panel bank-access" aria-labelledby="bank-access-title">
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
            <div className="connect-actions">
              <BankActionButton quiet type="button" disabled={busy}
                onClick={() => props.connect('personal')}>Connecter un compte personnel</BankActionButton>
              <BankActionButton quiet type="button" disabled={busy}
                onClick={() => props.connect('professional')}>Connecter un compte professionnel</BankActionButton>
            </div>
            {action?.type === 'connect' && <p role="status">Ouverture de l’autorisation bancaire…</p>}
          </section>
          <BankTransactions dashboard={dashboard} query={props.query} setQuery={props.setQuery}
            unavailable={props.historyAvailable ? null : <div>
              <p role="alert">{BANK_DATA_UNAVAILABLE}</p>
              {!props.bankReadFailed && <BankActionButton type="button" disabled={action !== null} onClick={props.retryRead}>Réessayer</BankActionButton>}
            </div>} />
        </div>
      </> : (
        <section className="section panel" aria-label="Données bancaires indisponibles">
          <p role="alert">{BANK_DATA_UNAVAILABLE}</p>
          <BankActionButton type="button" disabled={action !== null} onClick={props.retryRead}>{action ? 'Nouvelle tentative…' : 'Réessayer'}</BankActionButton>
        </section>
      )}
      {props.feedback}
    </main>
  )
}
