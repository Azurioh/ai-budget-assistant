import { useState } from 'react'
import { Switch } from '@/components/liquid-glass/controls/Switch'
import { GlassSelect } from '@/components/liquid-glass/glass-select'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { ACTIVITIES, type BudgetMonth } from '@/features/budget/domain/budget-records'
import { dayLabel, euros, rateLabel, type BudgetDisplay } from '@/features/budget/presentation/budget-display'
import type { useChargeActions } from '@/features/budget/presentation/use-charge-actions'
import { AmountRow } from '@/shared/ui/amount-row'
import { BudgetDraftReview } from '@/features/budget/presentation/budget-draft-review'
import { useBudgetDraft } from '@/features/budget/presentation/use-budget-draft'

const VERT_TINT = '#2e8a70'
const ACTIVITY_LABELS = {
  bnc: 'Prestations libérales (BNC)',
  cipav: 'Libérale, Cipav',
  'bic-services': 'Services artisanaux (BIC)',
  sales: 'Vente',
} satisfies Record<BudgetMonth['activity'], string>
const ACTIVITY_OPTIONS = ACTIVITIES.map((value) => ({ value, label: ACTIVITY_LABELS[value] }))
const SOCIAL_SOURCE = 'https://entreprendre.service-public.gouv.fr/vosdroits/F36232'
const TAX_SOURCE = 'https://entreprendre.service-public.gouv.fr/vosdroits/F23459'
type RateChange = { field: 'activity'; value: BudgetMonth['activity'] }
  | { field: 'incomeTaxIncluded'; value: boolean }
type Snapshot = Parameters<ReturnType<typeof useBudgetDraft>['open']>[0]

/** @param props Current rates and settings write actions.
 * @returns The contribution breakdown and its activity and tax controls.
 */
export function ContributionSettings({ budget, model }: {
  budget: BudgetDisplay
  model: Pick<ReturnType<typeof useChargeActions>, 'pending' | 'unavailable' | 'saveSettings'>
}) {
  const { activity, incomeTaxIncluded } = budget.settings
  const [change, setChange] = useState<RateChange | null>(null)
  const draft = useBudgetDraft(change && snapshotFor(change.field))
  const disabled = model.pending || model.unavailable
  const { contributions, contributionPayments } = budget.calculation
  const { deductedCents, socialBasisPoints, trainingBasisPoints, totalBasisPoints, receivedCents, rateYear, applicableYear, rateNeedsConfirmation } = contributions

  function saveActivity(value: string | null) {
    const next = ACTIVITIES.find((option) => option === value)
    if (next && next !== activity) {
      begin({ field: 'activity', value: next })
    }
  }

  function snapshotFor(field: RateChange['field']): Snapshot {
    return { version: budget.version, target: String(budget.settings[field]) }
  }

  function reset() {
    setChange(null)
    draft.clear()
  }

  function begin(next: RateChange) {
    if (disabled || change) {
      return
    }
    const snapshot = snapshotFor(next.field)
    draft.open(snapshot)
    setChange(next)
    void save({ next, snapshot })
  }

  async function save({ next, snapshot }: { next: RateChange; snapshot: Snapshot }) {
    const activityChange = next.field === 'activity'
    const ok = await model.saveSettings({
      values: activityChange ? { activity: next.value } : { incomeTaxIncluded: next.value },
      message: activityChange ? 'Activité enregistrée' : 'Versement libératoire enregistré',
      expected: snapshot.version,
      onStale: () => { draft.refuse(snapshot) },
    })
    if (ok) {
      reset()
    }
  }

  function retry() {
    if (change && draft.observed && !disabled) {
      void save({ next: change, snapshot: draft.observed })
    }
  }

  return (
    <section className="panel budget-block">
      <h2>Cotisations<span className="amount-number">{euros(deductedCents)}</span></h2>
      <p className="budget-subtle">Taux total : {rateLabel(totalBasisPoints)}</p>
      {rateNeedsConfirmation && <p className="budget-subtle">Taux {rateYear}, à confirmer pour {applicableYear}</p>}
      <details className="contribution-details">
        <summary>Modifier mes cotisations</summary>
        <div className="charges-panel">
          <GlassSelect label="Ton activité" className="charges-activity" value={change?.field === 'activity' ? change.value : activity}
            options={ACTIVITY_OPTIONS} disabled={disabled || change !== null} onValueChange={saveActivity} />
          <Switch label="Versement libératoire" description="L’impôt est payé avec les cotisations."
            color={VERT_TINT} checked={change?.field === 'incomeTaxIncluded' ? change.value : incomeTaxIncluded}
            disabled={disabled || change !== null}
            onChange={(checked) => { begin({ field: 'incomeTaxIncluded', value: checked }) }} />
          {change && !disabled && <div>
            {draft.confirmRequired && <BudgetDraftReview month={budget.version.month}
              details={change.field === 'activity' ? ACTIVITY_LABELS[activity] : `Versement libératoire · ${incomeTaxIncluded ? 'Activé' : 'Désactivé'}`}
              confirm={draft.confirm} />}
            {draft.observed && <GlassButton type="button" className="budget-action" onClick={retry}>Enregistrer le réglage</GlassButton>}
            <GlassButton type="button" className="budget-action" onClick={reset}>Annuler</GlassButton>
          </div>}
          <dl>
            <div><dt>{incomeTaxIncluded ? 'Cotisations et impôt' : 'Cotisations'}</dt><dd>{rateLabel(socialBasisPoints)}</dd></div>
            <div><dt>Formation professionnelle</dt><dd>{rateLabel(trainingBasisPoints)}</dd></div>
            <div><dt>Revenus pro déjà reçus</dt><dd>{euros(receivedCents)}</dd></div>
          </dl>
          <div className="charges-sources">
            <small>Taux officiels {rateYear}, <a className="budget-inline-link" href={SOCIAL_SOURCE}>Service Public</a> · <a className="budget-inline-link" href={TAX_SOURCE}>Versement libératoire</a></small>
          </div>
        </div>
      </details>
      {contributionPayments.length > 0 && <div>
        <p>Payé à l’URSSAF, avec l’argent déjà mis de côté</p>
        <ul className="amount-list">
          {contributionPayments.map((payment) => <AmountRow key={payment.id} name={dayLabel(payment.effectiveOn)} value={euros(payment.amountCents)} />)}
        </ul>
      </div>}
    </section>
  )
}
