import { useState } from 'react'
import { Switch } from '@/components/liquid-glass/controls/Switch'
import { GlassSelect } from '@/components/liquid-glass/glass-select'
import { ACTIVITIES, type BudgetMonth } from '@/features/budget/domain/budget-records'
import { dayLabel, euros, rateLabel, type BudgetDisplay } from '@/features/budget/presentation/budget-display'
import type { useChargeActions } from '@/features/budget/presentation/use-charge-actions'
import { AmountRow } from '@/shared/ui/amount-row'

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

/** @param props Current rates and settings write actions.
 * @returns The contribution breakdown and its activity and tax controls.
 */
export function ContributionSettings({ budget, model }: {
  budget: BudgetDisplay
  model: Pick<ReturnType<typeof useChargeActions>, 'pending' | 'saveSettings'>
}) {
  const { activity, incomeTaxIncluded } = budget.settings
  const [taxDraft, setTaxDraft] = useState<boolean | null>(null)
  const { contributions, contributionPayments } = budget.calculation
  const { deductedCents, socialBasisPoints, trainingBasisPoints, totalBasisPoints, receivedCents, rateYear, applicableYear, rateNeedsConfirmation } = contributions

  function saveActivity(value: string | null) {
    const next = ACTIVITIES.find((option) => option === value)
    if (next && next !== activity) {
      void model.saveSettings({ values: { activity: next }, message: 'Activité enregistrée' })
    }
  }

  async function saveTax(checked: boolean) {
    setTaxDraft(checked)
    await model.saveSettings({ values: { incomeTaxIncluded: checked }, message: 'Versement libératoire enregistré' })
    setTaxDraft(null)
  }

  return (
    <section className="budget-block">
      <h2>Cotisations<span className="amount-number">{euros(deductedCents)}</span></h2>
      <div className="charges-panel">
        <GlassSelect label="Ton activité" className="charges-activity" value={activity}
          options={ACTIVITY_OPTIONS} disabled={model.pending} onValueChange={saveActivity} />
        <Switch label="Versement libératoire" description="L’impôt est payé avec les cotisations."
          color={VERT_TINT} checked={taxDraft ?? incomeTaxIncluded} disabled={model.pending}
          onChange={(checked) => { void saveTax(checked) }} />
        <dl>
          <div><dt>{incomeTaxIncluded ? 'Cotisations et impôt' : 'Cotisations'}</dt><dd>{rateLabel(socialBasisPoints)}</dd></div>
          <div><dt>Formation professionnelle</dt><dd>{rateLabel(trainingBasisPoints)}</dd></div>
          <div><dt>Taux total</dt><dd>{rateLabel(totalBasisPoints)}</dd></div>
          <div><dt>Revenus pro déjà reçus</dt><dd>{euros(receivedCents)}</dd></div>
        </dl>
        <div className="charges-sources">
          <small>Taux officiels {rateYear}, <a className="budget-inline-link" href={SOCIAL_SOURCE}>Service Public</a> · <a className="budget-inline-link" href={TAX_SOURCE}>Versement libératoire</a></small>
          {rateNeedsConfirmation && <small>Taux {rateYear}, à confirmer pour {applicableYear}</small>}
        </div>
        {contributionPayments.length > 0 && <div>
          <p>Payé à l’URSSAF, avec l’argent déjà mis de côté</p>
          <ul className="amount-list">
            {contributionPayments.map((payment) => <AmountRow key={payment.id} name={dayLabel(payment.effectiveOn)} value={euros(payment.amountCents)} />)}
          </ul>
        </div>}
      </div>
    </section>
  )
}
