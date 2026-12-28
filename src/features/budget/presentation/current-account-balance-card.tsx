import { GlassButton } from '@/components/liquid-glass/glass-button'
import { operationAmount } from '@/features/budget/presentation/account-operation-display'
import { dayLabel, euros, type BudgetDisplay } from '@/features/budget/presentation/budget-display'
import type { useAccountActions } from '@/features/budget/presentation/use-account-actions'
import { AmountRow } from '@/shared/ui/amount-row'

const PARIS_INSTANT = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'medium', timeStyle: 'short' })

/** @param props Current balance read and its sync and edit actions.
 * @returns The adjusted and typed balances with separate pending and doubtful operations.
 */
export function CurrentAccountBalanceCard({ account, model, primary, bankBusy }: {
  account: BudgetDisplay['currentAccounts'][number]
  model: ReturnType<typeof useAccountActions>
  primary: boolean
  bankBusy: boolean
}) {
  const { balance, saved } = account
  const syncing = model.syncing === account.id
  return (
    <div className="current-balance">
      <p className="budget-subtle">{account.lastBookedSyncAt
        ? `Dernière synchronisation réussie le ${PARIS_INSTANT.format(account.lastBookedSyncAt)}`
        : 'Aucune synchronisation réussie.'}</p>
      {balance && saved ? <>
        <p>Solde actualisé <strong className="amount-number">{euros(balance.displayedCents)}</strong></p>
        <p className="budget-subtle">Saisi le {PARIS_INSTANT.format(saved.typedAt)} · {euros(saved.balanceCents)}</p>
      </> : <p>Aucun solde saisi.</p>}
      {!primary && <BalanceAction account={account} model={model} bankBusy={bankBusy} primary={false} />}
      {syncing && <p role="status">Synchronisation avant la saisie du solde…</p>}
      {balance && balance.pending.length > 0 && <div>
        <h4>Opérations en attente</h4>
        <ul className="amount-list">{balance.pending.map((operation) =>
          <AmountRow key={operation.id} name={operation.label ?? 'Opération bancaire'} note={dayLabel(operation.effectiveOn)}
            value={operationAmount(operation)} />)}</ul>
      </div>}
      {balance && balance.toCheck.length > 0 && <div>
        <h4>Vérifie ton solde</h4>
        <ul className="amount-list">{balance.toCheck.map(({ operation, applied }) =>
          <AmountRow key={operation.id} name={operation.label ?? 'Opération bancaire'}
            note={`${dayLabel(operation.effectiveOn)} · ${applied ? 'Incluse dans le solde' : 'Hors du solde'}`}
            value={operationAmount(operation)} />)}</ul>
      </div>}
    </div>
  )
}

/** @param props Current balance, edit action and button emphasis.
 * @returns The action for entering or correcting this account's balance.
 */
export function BalanceAction({ account, model, bankBusy, primary, accountName }: {
  account: BudgetDisplay['currentAccounts'][number]
  model: ReturnType<typeof useAccountActions>
  bankBusy: boolean
  primary: boolean
  accountName?: string
}) {
  const action = account.saved ? 'Corriger le solde' : 'Saisir le solde'
  const label = accountName ? `${action} · ${accountName}` : action
  return <GlassButton className={primary ? 'budget-primary' : 'budget-action'} material={primary ? 'tinted' : 'clear'}
    type="button" disabled={model.unavailable || bankBusy || model.pending || model.syncing !== null}
    onClick={(event) => { void model.openBalance({ event, account }) }}>{label}</GlassButton>
}
