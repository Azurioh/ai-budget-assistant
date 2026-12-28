import { BankActionButton } from '@/features/bank-sync/presentation/bank-action-button'
import type { FormEvent, ReactNode } from 'react'
import type { AccountKind } from '@/shared/domain/account-kind'
import type { DashboardAccount, DashboardSyncRun } from '@/features/bank-sync/application/ports/bank-dashboard.repository'
import { BankAccountObservations } from '@/features/bank-sync/presentation/bank-account-observations'
import { bankErrorMessage } from '@/features/bank-sync/presentation/bank-dashboard-messages'
import { bankAccountName, bankDate } from '@/features/bank-sync/presentation/bank-display'

const RECONNECT_CODES: ReadonlySet<string> = new Set([
  'ACCESS_DENIED', 'CLOSED_SESSION', 'EXPIRED_SESSION', 'RECONNECT_REQUIRED', 'REVOKED_SESSION', 'SESSION_DOES_NOT_EXIST',
])
const KIND_FIELD = 'kind'

function LastSync({ run }: { run: DashboardSyncRun | null }) {
  if (!run) {
    return <p>En attente de la première synchronisation.</p>
  }
  if (run.status === 'running') {
    return <p>Synchronisation en cours…</p>
  }
  if (run.status === 'interrupted') {
    return <p>La dernière synchronisation a été interrompue. Réessayez.</p>
  }
  if (run.status === 'failed') {
    return <p>{bankErrorMessage({ code: run.errorCode, fallback: 'La dernière synchronisation a échoué. Réessayez.' })}</p>
  }
  return (
    <div>
      <p>Dernière synchronisation : {bankDate(run.finishedAt)}.</p>
      <dl className="facts sync-counts">
        <div><dt>Ajoutées</dt><dd>{run.inserted}</dd></div>
        <div><dt>Déjà connues</dt><dd>{run.alreadyKnown}</dd></div>
        <div><dt>Doublons de référence conservés</dt><dd>{run.repeatedInFetch}</dd></div>
        <div><dt>En attente</dt><dd>{run.pending}</dd></div>
        <div><dt>Illisibles</dt><dd>{run.unreadable}</dd></div>
        <div><dt>Reçues</dt><dd>{run.received}</dd></div>
        <div><dt>Pages lues</dt><dd>{run.pages}</dd></div>
      </dl>
    </div>
  )
}

/** @param props The account, mutation state and owner actions.
 * @returns Account identity, sync result, kind correction and observations.
 */
export function BankAccountCard(props: {
  account: DashboardAccount
  busy: boolean
  saving: boolean
  syncing: boolean
  balance?: ReactNode
  historicalLinks?: ReactNode
  notice?: string
  connect: (kind: AccountKind) => void
  sync: (id: string) => void
  correct: (params: { accountId: string; kind: AccountKind }) => void
}) {
  const { account } = props
  const syncing = props.syncing || account.lastRun?.status === 'running'
  const reconnect = !account.accessActive || RECONNECT_CODES.has(account.lastRun?.errorCode ?? '')
  const failed = account.lastRun?.status === 'failed' || account.lastRun?.status === 'interrupted'
  const showDetails = reconnect || failed || syncing || props.notice !== undefined
  const syncLabel = failed ? 'Relancer la synchronisation' : 'Synchroniser le compte'

  function saveKind(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const kind = new FormData(event.currentTarget).get(KIND_FIELD)
    if (kind === 'personal' || kind === 'professional') {
      props.correct({ accountId: account.id, kind })
    }
  }

  return (
    <article className="panel account">
      <div>
        <h3>{bankAccountName(account)}</h3>
      </div>
      {props.balance}
      <details className="bank-account-details" open={showDetails || undefined}>
        <summary>Synchronisation et accès bancaire</summary>
        <div className="section">
          <p>Expiration de l’accès : {bankDate(account.validUntil)}</p>
          {account.sharedConnection && <p>La connexion bancaire est partagée avec un autre compte.</p>}
          <form method="post" className="kind-form" onSubmit={saveKind}>
            <label>
              Type de compte{account.kindSetByOwner ? ' (modifié manuellement)' : ''}
              <select key={account.kind} name={KIND_FIELD} defaultValue={account.kind} disabled={props.busy}>
                <option value="personal">Personnel</option>
                <option value="professional">Professionnel</option>
              </select>
            </label>
            <BankActionButton type="submit" disabled={props.busy}>{props.saving ? 'Enregistrement…' : 'Enregistrer le type'}</BankActionButton>
          </form>
          {props.historicalLinks}
          <div role="status">
            <LastSync run={account.lastRun} />
            {props.notice && <p>{props.notice}</p>}
          </div>
          {reconnect
            ? <BankActionButton type="button" disabled={props.busy || syncing} onClick={() => props.connect(account.kind)}>Reconnecter le compte</BankActionButton>
            : <BankActionButton type="button" disabled={props.busy || syncing} onClick={() => props.sync(account.id)}>{syncing ? 'Synchronisation…' : syncLabel}</BankActionButton>}
          <BankAccountObservations account={account} />
        </div>
      </details>
    </article>
  )
}
