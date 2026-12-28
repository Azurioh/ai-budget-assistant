import { GlassButton } from '@/components/liquid-glass/glass-button'
import { euros, monthLabel, type BudgetDisplay } from '@/features/budget/presentation/budget-display'
import type { useAccountActions } from '@/features/budget/presentation/use-account-actions'

/** @param props Current snapshot, account and protected unlink action.
 * @returns Historical income links that must be removed before changing the account kind.
 */
export function HistoricalIncomeLinks({ accountId, budget, model }: {
  accountId: string
  budget: BudgetDisplay
  model: Pick<ReturnType<typeof useAccountActions>, 'pending' | 'unavailable' | 'change'>
}) {
  const links = budget.historicalLinks.filter((link) => link.accountId === accountId)
  if (links.length === 0) {
    return null
  }
  return <section className="section">
    <h4>Revenus liés des mois précédents</h4>
    <p>Pour changer le type de ce compte, retire ces liens. Les revenus et leurs montants sont conservés.</p>
    <ul className="amount-list">
      {links.map(({ id, source, expectedOn, amountCents, transactionId }) => <li key={id}>
        <p>{source} · {monthLabel(expectedOn)} · {euros(amountCents)}</p>
        <GlassButton type="button" className="budget-action" disabled={model.pending || model.unavailable}
          onClick={() => { void model.change({
            command: { action: 'unlink-historical-income', id, accountId, transactionId }, message: 'Lien retiré. Le revenu est conservé.',
          }) }}>Délier ce revenu</GlassButton>
      </li>)}
    </ul>
  </section>
}
