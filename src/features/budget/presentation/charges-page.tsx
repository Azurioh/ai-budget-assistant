import { PageAmount } from '@/shared/ui/page-amount'
import { useLaptopLayout } from '@/shared/ui/use-laptop-layout'
import { BudgetReadNotice } from '@/features/budget/presentation/budget-notices'
import { useParisDayRefresh } from '@/features/budget/presentation/use-paris-day-refresh'
import { Add01Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { chargeDate } from '@/features/budget/domain/budget-calendar'
import type { FixedCharge } from '@/features/budget/domain/budget-records'
import { operationCountLabel, dayLabel, euros, type BudgetDisplay } from '@/features/budget/presentation/budget-display'
import { ChargeDialog } from '@/features/budget/presentation/charge-dialog'
import { ContributionSettings } from '@/features/budget/presentation/contribution-settings'
import { PlannedSavings } from '@/features/budget/presentation/planned-savings'
import { saveBudget } from '@/features/budget/presentation/server/budget.functions'
import { useChargeActions } from '@/features/budget/presentation/use-charge-actions'
import { AmountRow } from '@/shared/ui/amount-row'

/** @param props Current server snapshot and actions.
 * @returns Current contributions, planned savings, and fixed charges.
 */
export function ChargesPage({ budget, refresh, unavailable = false }: {
  budget: BudgetDisplay
  refresh: () => Promise<void>
  unavailable?: boolean
}) {
  const laptop = useLaptopLayout()
  const { calculation } = budget
  useParisDayRefresh({ nextDay: budget.nextDay, refresh })
  const model = useChargeActions({ budget, refresh, unavailable, write: saveBudget })
  const readNotice = unavailable ? <BudgetReadNotice refresh={refresh} /> : null
  const { editing, notice, error, pending, open, screen, undo } = model
  const reserved = calculation.chargesCents + calculation.contributions.deductedCents + calculation.savingsCents
  const suggested = new Set(budget.links.filter(({ kind }) => kind === 'charge').map(({ recordId }) => recordId))

  const heading = (
    <div key="heading" className="charges-heading">
      <PageAmount title="Charges" amount={euros(reserved)}>
        <p>Mis de côté ce mois-ci avant tes dépenses.</p>
        {calculation.otherCurrencyCount > 0 && <p>{operationCountLabel(calculation.otherCurrencyCount)} en devise étrangère hors calcul.</p>}
      </PageAmount>
      <GlassButton type="button" className="budget-primary" material="tinted" disabled={pending || unavailable}
        onClick={(event) => { open({ event, charge: 'new' }) }}>
        <HugeiconsIcon icon={Add01Icon} size={20} aria-hidden="true" /> Ajouter une charge
      </GlassButton>
    </div>
  )
  const fixed = (
    <section key="fixed" className={budget.charges.length > 0 ? 'panel budget-block charges-fixed' : 'budget-block charges-fixed'}>
      <h2>Charges fixes<span className="amount-number">{euros(calculation.chargesCents)}</span></h2>
      {budget.charges.length > 0
        ? <ul className="amount-list">{budget.charges.map((charge) =>
          <AmountRow key={charge.id} name={charge.name} value={euros(charge.amountCents)}
            note={chargeNote({ charge, today: budget.today, suggested: suggested.has(charge.id) })}
            onClick={(event) => { open({ event, charge }) }} />)}</ul>
        : <p className="budget-subtle">Aucune charge fixe ce mois-ci. Ajoutes-en une pour commencer.</p>}
    </section>
  )
  const contributions = <div key="contributions" className="charges-contributions"><ContributionSettings budget={budget} model={model} /></div>
  const savings = <div key="savings" className="charges-savings"><PlannedSavings calculation={calculation} version={budget.version} model={model} layoutReady={laptop !== null} /></div>
  return (
    <main className="budget-screen budget-page charges-page" ref={screen} tabIndex={-1}>
      {!editing && readNotice}
      <div className="charges-columns">
        {laptop ? <>
          <div className="charges-main-column">{heading}{fixed}{savings}</div>
          {contributions}
        </> : [heading, contributions, savings, fixed]}
      </div>
      {(notice || (!editing && error) || (!editing && pending)) && <div className="budget-feedback">
        {notice && <div className="budget-feedback-row">
          <p role="status">{notice.text}</p>
          {notice.undo && <GlassButton type="button" className="budget-action" disabled={pending || unavailable} onClick={undo}>Annuler</GlassButton>}
        </div>}
        {!editing && pending && <p role="status">Enregistrement…</p>}
        {!editing && error && <p className="income-error" role="alert">{error}</p>}
      </div>}
      {editing && <ChargeDialog budget={budget} charge={editing === 'new' ? null : editing} model={model} readNotice={readNotice} />}
    </main>
  )
}

function chargeNote({ charge, today, suggested }: { charge: FixedCharge; today: string; suggested: boolean }) {
  const due = chargeDate(charge)
  if (charge.paidOn !== null) {
    const paid = `Payée le ${dayLabel(charge.paidOn)}`
    if (charge.transactionId !== null) {
      return `${paid} · Opération liée`
    }
    return suggested ? `${paid} · Lien à confirmer` : paid
  }
  if (due < today || suggested) {
    return `À confirmer · Prévue le ${dayLabel(due)}`
  }
  return `Prévue le ${dayLabel(due)}`
}
