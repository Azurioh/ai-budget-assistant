import type { DashboardAccount } from '@/features/bank-sync/application/ports/bank-dashboard.repository'
import { bankDate } from '@/features/bank-sync/presentation/bank-display'

const PERCENT = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 1 })
const ACCOUNT_TYPES: Readonly<Record<string, string>> = {
  CACC: 'Current account',
  CARD: 'Card account',
  CASH: 'Cash account',
  LOAN: 'Loan account',
  SVGS: 'Savings account',
}

function share(params: { count: number; total: number }) {
  return params.total ? `${PERCENT.format(params.count / params.total)} (${params.count}/${params.total})` : 'Not known yet'
}

/** @param props The account and the observations derived from its operations.
 * @returns History depth, data coverage and card evidence.
 */
export function BankAccountObservations({ account }: { account: DashboardAccount }) {
  const { observations, ignoredByStatus } = account
  const booked = observations?.booked ?? 0
  const pending = observations?.pending ?? 0
  const total = booked + pending
  const cardByCode = observations?.cardByCode ?? 0
  const cardByLabel = observations?.cardByLabel ?? 0
  const cards = cardByCode + cardByLabel
  let historyDepth = observations?.historyDays == null ? 'Not known yet' : `${observations.historyDays} days`
  if (account.historyStatus === 'awaiting') {
    historyDepth = 'Inconclusive until the first full sync succeeds. Retry a failed first sync promptly.'
  } else if (account.historyStatus === 'inconclusive') {
    historyDepth = 'Inconclusive. Reconnect this account to measure history depth.'
  }
  let cardStatus = 'Not known yet'
  if (total) {
    cardStatus = cards
      ? `${cards} found · ${cardByCode} by bank code · ${cardByLabel} by label (guess)`
      : 'None found (0)'
  }
  return (
    <details>
      <summary>Observations</summary>
      <dl className="facts">
        <div><dt>Oldest booked date</dt><dd>{bankDate(observations?.oldestBookedDate)}</dd></div>
        <div><dt>Newest booked date</dt><dd>{bankDate(observations?.newestBookedDate)}</dd></div>
        <div><dt>History depth</dt><dd>{historyDepth}</dd></div>
        <div><dt>Booked</dt><dd>{booked}</dd></div>
        <div><dt>Pending</dt><dd>{pending}</dd></div>
        <div>
          <dt>Ignored in last successful sync</dt>
          <dd>{ignoredByStatus
            ? `Scheduled ${ignoredByStatus.SCHD} · Cancelled ${ignoredByStatus.CNCL} · Rejected ${ignoredByStatus.RJCT} · Other ${ignoredByStatus.OTHR}`
            : 'Not known yet'}
          </dd>
        </div>
        <div><dt>With a label</dt><dd>{share({ count: observations?.withLabel ?? 0, total })}</dd></div>
        <div><dt>With a counterparty</dt><dd>{share({ count: observations?.withCounterparty ?? 0, total })}</dd></div>
        <div><dt>With a bank reference</dt><dd>{share({ count: observations?.withReference ?? 0, total })}</dd></div>
        <div><dt>Repeated bank references</dt><dd>{observations?.repeatedReferences ?? 0}</dd></div>
        <div><dt>Card operations</dt><dd>{cardStatus}</dd></div>
        <div><dt>Account type from bank</dt><dd>{ACCOUNT_TYPES[account.cashAccountType ?? ''] || account.product || 'Not known yet'}</dd></div>
        <div><dt>Bank access expiry</dt><dd>{bankDate(account.validUntil)}</dd></div>
      </dl>
    </details>
  )
}
