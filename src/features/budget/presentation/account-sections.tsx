import { GlassButton } from '@/components/liquid-glass/glass-button'
import { dayLabel, euros, type BudgetDisplay } from '@/features/budget/presentation/budget-display'
import type { useAccountActions } from '@/features/budget/presentation/use-account-actions'
import { AmountRow } from '@/shared/ui/amount-row'

type Model = ReturnType<typeof useAccountActions>
type SectionProps = { budget: BudgetDisplay; model: Pick<Model, 'unavailable' | 'pending' | 'syncing' | 'open'> }

/** @param props Account data and its actions.
 * @returns The independently typed savings balances and their total.
 */
export function SavingsAccounts({ budget, model }: SectionProps) {
  const { savings } = budget
  const total = savings.reduce((sum, account) => sum + account.balanceCents, 0)
  return (
    <section className="panel budget-block accounts-savings" aria-labelledby="accounts-savings">
      <h2 id="accounts-savings">Épargne <span className="amount-number">{euros(total)}</span></h2>
      <p className="budget-subtle">Soldes saisis à la main, hors du reste à dépenser.</p>
      {savings.length > 0 && <ul className="amount-list">{savings.map((account) =>
        <AmountRow key={account.id} name={account.name} note={`Saisi le ${dayLabel(account.balanceUpdatedOn)} · Modifier`}
          value={euros(account.balanceCents)} onClick={(event) => { model.open({ event, target: { type: 'savings', account } }) }} />)}</ul>}
      <GlassButton className="budget-action" type="button" disabled={model.unavailable || model.pending || model.syncing !== null}
        onClick={(event) => { model.open({ event, target: { type: 'savings', account: null } }) }}>Ajouter un compte épargne</GlassButton>
    </section>
  )
}
