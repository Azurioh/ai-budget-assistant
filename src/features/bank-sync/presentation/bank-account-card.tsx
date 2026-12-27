import type { FormEvent } from 'react'
import type { AccountKind } from '@/features/bank-sync/application/ports/authorization.repository'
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
    return <p>Last sync: waiting for the first sync.</p>
  }
  if (run.status === 'running') {
    return <p>Sync in progress…</p>
  }
  if (run.status === 'interrupted') {
    return <p>The last sync was interrupted. Try again.</p>
  }
  if (run.status === 'failed') {
    return <p>{bankErrorMessage({ code: run.errorCode, fallback: 'The last sync failed. Try again.' })}</p>
  }
  return (
    <div>
      <p>Last synced {bankDate(run.finishedAt)}.</p>
      <dl className="facts sync-counts">
        <div><dt>Added</dt><dd>{run.inserted}</dd></div>
        <div><dt>Already known</dt><dd>{run.alreadyKnown}</dd></div>
        <div><dt>Identical reference repeats kept</dt><dd>{run.repeatedInFetch}</dd></div>
        <div><dt>Pending</dt><dd>{run.pending}</dd></div>
        <div><dt>Unreadable</dt><dd>{run.unreadable}</dd></div>
        <div><dt>Received</dt><dd>{run.received}</dd></div>
        <div><dt>Pages read</dt><dd>{run.pages}</dd></div>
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
  notice?: string
  connect: (kind: AccountKind) => void
  sync: (id: string) => void
  correct: (params: { accountId: string; kind: AccountKind }) => void
}) {
  const { account } = props
  const syncing = props.syncing || account.lastRun?.status === 'running'
  const reconnect = !account.accessActive || RECONNECT_CODES.has(account.lastRun?.errorCode ?? '')
  const failed = account.lastRun?.status === 'failed' || account.lastRun?.status === 'interrupted'
  const syncLabel = failed ? 'Retry sync' : 'Sync account'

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
        <p>Access expires {bankDate(account.validUntil)}.</p>
        {account.sharedConnection && <p>Shares a bank connection with another account.</p>}
      </div>
      <form className="kind-form" onSubmit={saveKind}>
        <label>
          Account kind{account.kindSetByOwner ? ' (owner set)' : ''}
          <select key={account.kind} name={KIND_FIELD} defaultValue={account.kind} disabled={props.busy}>
            <option value="personal">Personal</option>
            <option value="professional">Professional</option>
          </select>
        </label>
        <button type="submit" disabled={props.busy}>{props.saving ? 'Saving kind…' : 'Save kind'}</button>
      </form>
      <div role="status">
        <LastSync run={account.lastRun} />
        {props.notice && <p>{props.notice}</p>}
      </div>
      {reconnect
        ? <button type="button" disabled={props.busy || syncing} onClick={() => props.connect(account.kind)}>Reconnect account</button>
        : <button type="button" disabled={props.busy || syncing} onClick={() => props.sync(account.id)}>{syncing ? 'Syncing…' : syncLabel}</button>}
      <BankAccountObservations account={account} />
    </article>
  )
}
