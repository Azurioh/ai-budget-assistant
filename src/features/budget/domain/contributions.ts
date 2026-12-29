import type { BudgetMonth, Income } from '@/features/budget/domain/budget-records'

const RATE_YEAR = 2026
const BASIS_POINTS = 10_000
const RATE_SCHEDULE = {
  bnc: { social: 2560, socialWithTax: 2780, training: 20 },
  cipav: { social: 2320, socialWithTax: 2540, training: 20 },
  'bic-services': { social: 2120, socialWithTax: 2290, training: 30 },
  sales: { social: 1230, socialWithTax: 1330, training: 10 },
} satisfies Record<BudgetMonth['activity'], { social: number; socialWithTax: number; training: number }>

/** @param params Monthly settings and income belonging to the month.
 * @returns Contributions deducted and still estimated, with the applied rate.
 */
export function calculateContributions(params: { settings: BudgetMonth; incomes: readonly Income[] }) {
  const { settings, incomes } = params
  const rates = RATE_SCHEDULE[settings.activity]
  const socialBasisPoints = settings.incomeTaxIncluded ? rates.socialWithTax : rates.social
  const totalBasisPoints = socialBasisPoints + rates.training
  let receivedCents = 0
  let allSureCents = 0
  for (const income of incomes) {
    if (income.certainty === 'sure' && income.accountKind === 'professional') {
      allSureCents += income.amountCents
      if (income.receivedOn !== null) {
        receivedCents += income.amountCents
      }
    }
  }
  const deductedCents = applyRate({ cents: receivedCents, rate: totalBasisPoints })
  const applicableYear = Number(settings.month.slice(0, 4))
  return {
    deductedCents,
    estimatedCents: applyRate({ cents: allSureCents, rate: totalBasisPoints }) - deductedCents,
    receivedCents,
    socialBasisPoints,
    trainingBasisPoints: rates.training,
    totalBasisPoints,
    rateYear: RATE_YEAR,
    applicableYear,
    rateNeedsConfirmation: applicableYear !== RATE_YEAR,
  }
}

function applyRate(params: { cents: number; rate: number }): number {
  return Number((BigInt(params.cents) * BigInt(params.rate) + BigInt(BASIS_POINTS / 2)) / BigInt(BASIS_POINTS))
}
