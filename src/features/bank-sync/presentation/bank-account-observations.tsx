import type { DashboardAccount } from '@/features/bank-sync/application/ports/bank-dashboard.repository'
import { BANK_UNKNOWN, bankDate } from '@/features/bank-sync/presentation/bank-display'

const PERCENT = new Intl.NumberFormat('fr-FR', { style: 'percent', maximumFractionDigits: 1 })
const ACCOUNT_TYPES: Readonly<Record<string, string>> = {
  CACC: 'Compte courant',
  CARD: 'Compte de carte',
  CASH: 'Compte espèces',
  LOAN: 'Compte de prêt',
  SVGS: 'Compte d’épargne',
}

function share(params: { count: number; total: number }) {
  return params.total ? `${PERCENT.format(params.count / params.total)} (${params.count}/${params.total})` : BANK_UNKNOWN
}

/** @param props The account and the observations derived from its operations.
 * @returns Profondeur de l’historique, data coverage and card evidence.
 */
export function BankAccountObservations({ account }: { account: DashboardAccount }) {
  const { observations, ignoredByStatus } = account
  const booked = observations?.booked ?? 0
  const pending = observations?.pending ?? 0
  const total = booked + pending
  const cardByCode = observations?.cardByCode ?? 0
  const cardByLabel = observations?.cardByLabel ?? 0
  const cards = cardByCode + cardByLabel
  let historyDepth = observations?.historyDays == null ? BANK_UNKNOWN : `${observations.historyDays} j`
  if (account.historyStatus === 'awaiting') {
    historyDepth = 'Historique indéterminé avant la première synchronisation complète. Si elle a échoué, relancez-la rapidement.'
  } else if (account.historyStatus === 'inconclusive') {
    historyDepth = 'Historique indéterminé. Reconnectez ce compte pour mesurer sa durée.'
  }
  let cardStatus = BANK_UNKNOWN
  if (total) {
    cardStatus = cards
      ? `${cards} trouvées · ${cardByCode} selon le code bancaire · ${cardByLabel} selon le libellé (estimation)`
      : 'Aucune trouvée (0)'
  }
  return (
    <details>
      <summary>Observations</summary>
      <dl className="facts">
        <div><dt>Première opération comptabilisée</dt><dd>{bankDate(observations?.oldestBookedDate)}</dd></div>
        <div><dt>Dernière opération comptabilisée</dt><dd>{bankDate(observations?.newestBookedDate)}</dd></div>
        <div><dt>Profondeur de l’historique</dt><dd>{historyDepth}</dd></div>
        <div><dt>Comptabilisées</dt><dd>{booked}</dd></div>
        <div><dt>En attente</dt><dd>{pending}</dd></div>
        <div>
          <dt>Ignorées lors de la dernière synchronisation réussie</dt>
          <dd>{ignoredByStatus
            ? `Prévues ${ignoredByStatus.SCHD} · Annulées ${ignoredByStatus.CNCL} · Rejetées ${ignoredByStatus.RJCT} · Autres ${ignoredByStatus.OTHR}`
            : BANK_UNKNOWN}
          </dd>
        </div>
        <div><dt>Avec un libellé</dt><dd>{share({ count: observations?.withLabel ?? 0, total })}</dd></div>
        <div><dt>Avec une contrepartie</dt><dd>{share({ count: observations?.withCounterparty ?? 0, total })}</dd></div>
        <div><dt>Avec une référence bancaire</dt><dd>{share({ count: observations?.withReference ?? 0, total })}</dd></div>
        <div><dt>Références bancaires répétées</dt><dd>{observations?.repeatedReferences ?? 0}</dd></div>
        <div><dt>Opérations par carte</dt><dd>{cardStatus}</dd></div>
        <div><dt>Type de compte indiqué par la banque</dt><dd>{ACCOUNT_TYPES[account.cashAccountType ?? ''] || account.product || BANK_UNKNOWN}</dd></div>
        <div><dt>Expiration de l’accès bancaire</dt><dd>{bankDate(account.validUntil)}</dd></div>
      </dl>
    </details>
  )
}
