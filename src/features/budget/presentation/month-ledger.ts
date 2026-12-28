import { chargeDate } from '@/features/budget/domain/budget-calendar'
import { dayLabel, euros, operationCountLabel, rateLabel, type BudgetDisplay } from '@/features/budget/presentation/budget-display'

type Line = { id: string; name: string; note: string; cents: number }
type Part = { id: string; name: string; note: string; cents: number; lines: Line[] }

/** @param budget The protected month data.
 * @returns Whether there is a record or amount to explain in the month breakdown.
 */
export function hasLedgerEntries({ calculation, charges, incomes, operations }: BudgetDisplay) {
  return incomes.some(({ certainty }) => certainty === 'sure')
    || charges.length > 0
    || calculation.savingsCents !== 0
    || calculation.contributionPayments.length > 0
    || operations.some(({ currency, treatment }) =>
      currency === 'EUR' && ['spending', 'awaiting-answer', 'refund'].includes(treatment))
}

/** @param budget The protected month data.
 * @returns The four deductions with their details, in calculation order.
 */
export function ledgerParts(budget: BudgetDisplay): Part[] {
  const { calculation, charges, operations, settings, today } = budget
  const { contributions, plannedSavingsCents, movedSavingsCents, savingsCents } = calculation
  const paid = charges.filter((charge) => charge.paidOn !== null).length
  const upcoming = charges.filter((charge) => charge.paidOn === null && chargeDate(charge) > today).length
  const due = charges.length - paid - upcoming
  const spending = operations.filter((operation) => operation.currency === 'EUR'
    && ['spending', 'awaiting-answer', 'refund'].includes(operation.treatment))
  const rate = rateLabel(contributions.totalBasisPoints)
  const movedMore = movedSavingsCents > plannedSavingsCents
  return [
    { id: 'charges', name: 'Charges fixes', cents: calculation.chargesCents,
      note: `${paid} ${paid === 1 ? 'payée' : 'payées'}, ${upcoming} à venir${due > 0 ? `, ${due} à confirmer` : ''}`,
      lines: charges.map((charge) => ({
        id: charge.id, name: charge.name, cents: charge.amountCents,
        note: charge.paidOn === null ? `Prévu le ${dayLabel(chargeDate(charge))}` : `Payé le ${dayLabel(charge.paidOn)}`,
      })) },
    { id: 'contributions', name: settings.incomeTaxIncluded ? 'Cotisations et impôt' : 'Cotisations', cents: contributions.deductedCents,
      note: `${rate} de ${euros(contributions.receivedCents)}`,
      lines: [{ id: 'received', name: 'Revenus pro reçus', note: `Taux appliqué : ${rate}, formation comprise`, cents: contributions.receivedCents },
        ...calculation.contributionPayments.map((payment) => ({
          id: payment.id, name: 'Payé à l’URSSAF, avec l’argent déjà mis de côté',
          note: dayLabel(payment.effectiveOn), cents: payment.amountCents,
        }))] },
    { id: 'savings', name: movedMore ? 'Épargne du mois' : 'Épargne prévue', cents: savingsCents,
      note: movedMore ? `${euros(plannedSavingsCents)} prévus, ${euros(movedSavingsCents)} versés` : 'Choisie pour ce mois',
      lines: [{ id: 'planned', name: movedMore ? 'Mis de côté' : 'À mettre de côté',
        note: 'Épargne du mois', cents: savingsCents }] },
    { id: 'spending', name: 'Déjà dépensé', cents: calculation.spendingCents,
      note: `${operationCountLabel(spending.length)} depuis le 1er`,
      lines: spending.map((operation) => ({
        id: operation.id, name: operation.label ?? 'Opération bancaire', note: dayLabel(operation.effectiveOn),
        cents: operation.treatment === 'refund' ? -operation.amountCents : operation.amountCents,
      })) },
  ]
}
