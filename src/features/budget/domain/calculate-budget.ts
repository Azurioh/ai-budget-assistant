import { dayOf, daysInMonth, monthOf, shiftDay } from '@/features/budget/domain/budget-calendar'
import type { BudgetMonth, FixedCharge, Income } from '@/features/budget/domain/budget-records'
import { calculateContributions } from '@/features/budget/domain/contributions'
import { isMonthlyOperation, type TreatedOperation } from '@/features/budget/domain/treat-operations'

const CENTS_PER_EURO = 100

/** @param params Paris date, month settings, typed amounts and treated operations.
 * @returns Monthly totals and daily running balance in integer cents.
 */
export function calculateBudget(params: {
  today: string
  settings: BudgetMonth
  incomes: readonly Income[]
  charges: readonly FixedCharge[]
  operations: readonly TreatedOperation[]
}) {
  const { today, settings, operations } = params
  const incomes = params.incomes.filter((income) => monthOf(income.expectedOn) === settings.month)
  let sureCents = 0
  let unreceivedSureCents = 0
  let probableCents = 0
  let uncertainCents = 0
  for (const income of incomes) {
    switch (income.certainty) {
      case 'sure':
        sureCents += income.amountCents
        if (income.receivedOn === null) {
          unreceivedSureCents += income.amountCents
        }
        break
      case 'probable':
        probableCents += income.amountCents
        break
      case 'uncertain':
        uncertainCents += income.amountCents
        break
    }
  }
  const chargesCents = params.charges.reduce((total, charge) =>
    monthOf(charge.month) === settings.month ? total + charge.amountCents : total, 0)
  const contributions = calculateContributions({ settings, incomes })
  const spendingByDate = new Map<string, number>()
  let movedSavingsCents = 0
  let spendingCents = 0
  let otherCurrencyCount = 0
  const contributionPayments = []
  for (const operation of operations) {
    if (!isMonthlyOperation({ operation, month: settings.month, today })) {
      continue
    }
    if (operation.currency !== 'EUR') {
      otherCurrencyCount++
      continue
    }
    if (operation.treatment === 'contribution-payment') {
      contributionPayments.push(operation)
    }
    if (operation.treatment === 'savings') {
      movedSavingsCents += operation.direction === 'debit' ? operation.amountCents : -operation.amountCents
    }
    const net = spendingFor(operation)
    spendingCents += net
    const spendingDate = operation.effectiveOn > today ? today : operation.effectiveOn
    spendingByDate.set(spendingDate, (spendingByDate.get(spendingDate) ?? 0) + net)
  }

  const savingsCents = Math.max(settings.plannedSavingsCents, movedSavingsCents)
  const startCents = sureCents - chargesCents - contributions.deductedCents - savingsCents
  const remainingCents = startCents - spendingCents
  const todayDay = dayOf(today)
  const monthDays = daysInMonth(settings.month)
  const daysLeft = monthDays - todayDay + 1
  const dailyEuros = Math.max(0, Math.floor(remainingCents / daysLeft / CENTS_PER_EURO))
  return {
    sureCents, unreceivedSureCents, probableCents, uncertainCents, chargesCents, contributions, contributionPayments,
    plannedSavingsCents: settings.plannedSavingsCents, movedSavingsCents, savingsCents, spendingCents, otherCurrencyCount,
    startCents, remainingCents, daysLeft, dailyEuros,
    curve: startCents <= 0 ? null : makeCurve({ startCents, month: settings.month, monthDays, todayDay, spendingByDate }),
  }
}

function spendingFor(operation: TreatedOperation): number {
  switch (operation.treatment) {
    case 'spending':
    case 'awaiting-answer':
      return operation.amountCents
    case 'refund':
      return -operation.amountCents
    default:
      return 0
  }
}

function makeCurve(params: {
  startCents: number
  month: string
  monthDays: number
  todayDay: number
  spendingByDate: ReadonlyMap<string, number>
}) {
  const { startCents, month, monthDays, todayDay, spendingByDate } = params
  const points = []
  let dailyBalance = startCents
  for (let day = 0; day <= monthDays; day++) {
    const date = day === 0 ? null : shiftDay({ date: month, days: day - 1 })
    const spendingCents = date === null ? 0 : (spendingByDate.get(date) ?? 0)
    dailyBalance -= spendingCents
    points.push({
      day,
      spendingCents,
      balanceCents: day <= todayDay ? dailyBalance : null,
      evenPaceCents: Math.round(startCents * (monthDays - day) / monthDays),
    })
  }
  return points
}
