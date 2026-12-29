import { describe, expect, it } from 'vitest'
import { chargeDate } from '@/features/budget/domain/budget-calendar'
import { CHARGE, CREDIT, DEBIT, EXPECTED, instant, NOW, RECEIVED, SAVINGS, SAVINGS_ANSWER, SETTINGS, TODAY } from '@/features/budget/domain/budget-fixtures'
import type { BudgetMonth, BudgetOperation, Income, OperationCorrection } from '@/features/budget/domain/budget-records'
import { calculateBudget } from '@/features/budget/domain/calculate-budget'
import { calculateContributions } from '@/features/budget/domain/contributions'
import { treatOperations } from '@/features/budget/domain/treat-operations'
import { parisDate } from '@/shared/providers/paris-date'

const PERSONAL: Income = {
  ...RECEIVED, id: 'personal-income', amountCents: 20_000, accountKind: 'personal', transactionId: 'personal-earnings',
}
const PROBABLE: Income = { ...EXPECTED, id: 'probable', amountCents: 48_000, certainty: 'probable' }
const UNCERTAIN: Income = { ...EXPECTED, id: 'uncertain', amountCents: 99_999, certainty: 'uncertain' }
const CONTRIBUTION: BudgetOperation = { ...DEBIT, id: 'urssaf', amountCents: 31_000, label: 'VIR URSSAF' }
const TRANSFER: BudgetOperation = { ...DEBIT, id: 'unanswered', amountCents: 8_000, label: 'VIRT ABCD' }
const EXAMPLE_OPERATIONS: BudgetOperation[] = [
  DEBIT,
  { ...DEBIT, id: 'pending', amountCents: 1_240, status: 'pending' },
  TRANSFER,
  { ...CREDIT, id: 'refund', amountCents: 1_560 },
  { ...DEBIT, id: 'rent', amountCents: 64_000, linked: true },
  { ...DEBIT, id: 'transfer-debit', amountCents: 90_000, label: 'VIR SEPA' },
  { ...CREDIT, id: 'transfer-credit', amountCents: 90_000 },
  { ...DEBIT, id: 'savings-debit', amountCents: 15_000, label: 'VIR LIVRET' },
  { ...CREDIT, id: 'earnings', amountCents: 150_000, linked: true },
  { ...CREDIT, id: 'personal-earnings', amountCents: 20_000, linked: true },
  { ...CREDIT, id: 'other-credit', amountCents: 7_500 },
]
const EXAMPLE_CORRECTIONS: OperationCorrection[] = [
  SAVINGS_ANSWER,
  { transactionId: 'refund', treatment: 'refund', savingsAccountId: null, answeredAt: NOW },
]

function example(params: { operations?: BudgetOperation[]; corrections?: OperationCorrection[]; expected?: Income } = {}) {
  const { operations = [CONTRIBUTION], corrections = [], expected = EXPECTED } = params
  return calculateBudget({
    today: TODAY, settings: SETTINGS, incomes: [RECEIVED, expected, PERSONAL, PROBABLE],
    charges: [
      { ...CHARGE, paidOn: '2026-10-01', transactionId: 'rent' },
      { ...CHARGE, id: 'bill', name: 'Forfait', amountCents: 3_598, day: 25 },
    ],
    operations: treatOperations({
      operations: [...EXAMPLE_OPERATIONS, ...operations], corrections: [...EXAMPLE_CORRECTIONS, ...corrections], savings: [SAVINGS],
    }),
  })
}

describe('monthly budget', () => {
  it('reproduces each line of the worked example and reconciles the curve', () => {
    const budget = example()
    expect(budget).toMatchObject({
      sureCents: 230_000, chargesCents: 67_598, unreceivedSureCents: 60_000, probableCents: 48_000,
      contributions: { deductedCents: 42_000, estimatedCents: 16_800 }, plannedSavingsCents: 20_000,
      movedSavingsCents: 15_000, savingsCents: 20_000, spendingCents: 12_240, startCents: 100_402,
      remainingCents: 88_162, daysLeft: 18, dailyEuros: 48,
      contributionPayments: [{ amountCents: 31_000, treatment: 'contribution-payment' }],
    })
    expect(budget.sureCents - budget.chargesCents).toBe(162_402)
    expect(budget.sureCents - budget.chargesCents - budget.contributions.deductedCents).toBe(120_402)
    expect(budget.curve?.[0]?.balanceCents).toBe(100_402)
    expect(budget.curve?.[14]?.balanceCents).toBe(88_162)
    expect(budget.curve?.[31]).toMatchObject({ balanceCents: null, evenPaceCents: 0 })
    expect(budget.curve?.reduce((sum, point) => sum + point.spendingCents, 0)).toBe(budget.spendingCents)
  })

  it('deducts the estimate once the expected income arrives', () => {
    const budget = example({ expected: { ...EXPECTED, receivedOn: '2026-10-14' } })
    expect(budget.contributions).toMatchObject({ deductedCents: 58_800, estimatedCents: 0 })
    expect(budget.remainingCents).toBe(71_362)
  })

  it.each([
    { operations: [] },
    { operations: [{ ...CONTRIBUTION, amountCents: 90_000 }] },
    { operations: [{ ...CONTRIBUTION, amountCents: 500, status: 'pending' }, { ...CONTRIBUTION, id: 'another', amountCents: 95_000 }] },
  ] satisfies { operations: BudgetOperation[] }[])('excludes contribution payments from spending and the curve (%j)', ({ operations }) => {
    const budget = example({ operations })
    const baseline = example()
    expect(budget.remainingCents).toBe(88_162)
    expect(budget.spendingCents).toBe(12_240)
    expect(budget.curve).toEqual(baseline.curve)
  })

  it('counts an URSSAF debit corrected by the owner as spending', () => {
    const budget = example({ corrections: [
      { ...SAVINGS_ANSWER, transactionId: CONTRIBUTION.id, treatment: 'spending', savingsAccountId: null },
    ] })
    expect(budget).toMatchObject({ spendingCents: 43_240, remainingCents: 57_162, contributionPayments: [] })
  })

  it('accounts for savings moved out and back, with planned savings as the floor', () => {
    const out = { ...SAVINGS_ANSWER, transactionId: TRANSFER.id }
    expect(example({ corrections: [out] })).toMatchObject({
      movedSavingsCents: 23_000, savingsCents: 23_000, spendingCents: 4_240, remainingCents: 93_162,
    })
    const credit = { ...CREDIT, id: 'savings-return', amountCents: 10_000 }
    const corrections = [out, { ...SAVINGS_ANSWER, transactionId: credit.id }]
    expect(example({ operations: [credit], corrections })).toMatchObject({
      movedSavingsCents: 13_000, savingsCents: 20_000, remainingCents: 96_162,
    })
    expect(example({ operations: [{ ...credit, amountCents: 25_000 }], corrections })).toMatchObject({
      movedSavingsCents: -2_000, savingsCents: 20_000, remainingCents: 96_162,
    })
  })

  it('handles no data, a negative month, and the final day', () => {
    const empty = { today: '2026-10-31', settings: { ...SETTINGS, plannedSavingsCents: 0 }, incomes: [], charges: [], operations: [] }
    const emptyBudget = calculateBudget(empty)
    expect(emptyBudget).toMatchObject({ remainingCents: 0, daysLeft: 1, dailyEuros: 0 })
    expect(emptyBudget.curve).toHaveLength(32)
    expect(emptyBudget.curve?.[31]).toEqual({ day: 31, balanceCents: 0, spendingCents: 0, evenPaceCents: null })
    expect(calculateBudget({ ...empty, charges: [CHARGE], incomes: [PROBABLE, UNCERTAIN] })).toMatchObject({
      sureCents: 0, probableCents: 48_000, uncertainCents: 99_999, remainingCents: -64_000, dailyEuros: 0,
    })
    expect(calculateBudget({ ...empty, incomes: [PERSONAL] })).toMatchObject({ dailyEuros: 200 })
  })

  it('reconciles daily points with totals when charges exceed sure income', () => {
    const operations = treatOperations({
      operations: [{ ...DEBIT, effectiveOn: '2026-10-28' }], corrections: [], savings: [],
    })
    const budget = calculateBudget({ today: TODAY, settings: SETTINGS, incomes: [PERSONAL], charges: [CHARGE], operations })
    expect(budget.curve?.[0]).toMatchObject({ balanceCents: budget.startCents, evenPaceCents: null })
    expect(budget.curve?.[14]).toMatchObject({ balanceCents: budget.remainingCents, spendingCents: DEBIT.amountCents })
    expect(budget.curve?.[15]).toMatchObject({ balanceCents: null, spendingCents: 0, evenPaceCents: null })
    expect(budget.remainingCents).toBeLessThan(0)
  })

  it('carries surplus refunds forward against later spending without sure income', () => {
    const refund = { ...CREDIT, id: 'refund', amountCents: 15_000, effectiveOn: '2026-10-01' }
    const operations = treatOperations({
      operations: [refund, { ...DEBIT, amountCents: 25_000, effectiveOn: '2026-10-02' }],
      corrections: [{ ...SAVINGS_ANSWER, transactionId: refund.id, treatment: 'refund', savingsAccountId: null }],
      savings: [],
    })
    const budget = calculateBudget({ today: TODAY, settings: { ...SETTINGS, plannedSavingsCents: 0 },
      incomes: [], charges: [], operations })
    expect(budget.curve?.[1]).toMatchObject({ balanceCents: 15_000, spendingCents: -15_000, evenPaceCents: null })
    expect(budget.curve?.[2]).toMatchObject({ balanceCents: -10_000, spendingCents: 25_000, evenPaceCents: null })
    expect(budget).toMatchObject({ spendingCents: 10_000, remainingCents: -10_000 })
  })

  it('keeps linked and foreign-currency debits out of current spending and subtracts a refund', () => {
    const rent = { ...DEBIT, id: 'rent', amountCents: 64_000 }
    const refund = { ...CREDIT, id: 'refund', amountCents: 1_560 }
    const corrections = [{ ...SAVINGS_ANSWER, transactionId: refund.id, treatment: 'refund', savingsAccountId: null }] as const
    const operations = treatOperations({
      operations: [{ ...rent, linked: true }, refund, { ...DEBIT, id: 'dollar', currency: 'USD' }], corrections, savings: [],
    })
    const input = { today: TODAY, settings: SETTINGS, incomes: [RECEIVED], operations }
    expect(calculateBudget({ ...input, charges: [{ ...CHARGE, transactionId: rent.id }] })).toMatchObject({
      chargesCents: 64_000, spendingCents: -1_560, otherCurrencyCount: 1,
    })
    expect(calculateBudget({ ...input, charges: [{ ...CHARGE, month: '2026-11-01', transactionId: rent.id }] })).toMatchObject({
      chargesCents: 0, spendingCents: -1_560,
    })
  })
})

describe('contributions', () => {
  const rates: [BudgetMonth['activity'], boolean, number][] = [
    ['bnc', false, 2580], ['bnc', true, 2800], ['cipav', false, 2340], ['cipav', true, 2560],
    ['bic-services', false, 2150], ['bic-services', true, 2320], ['sales', false, 1240], ['sales', true, 1340],
  ]
  it.each(rates)('%s with tax %s uses %s basis points', (activity, incomeTaxIncluded, rate) => {
    const settings = { ...SETTINGS, activity, incomeTaxIncluded }
    const incomes = [RECEIVED, EXPECTED, PERSONAL, PROBABLE, UNCERTAIN]
    const value = calculateContributions({ settings, incomes })
    expect(value).toMatchObject({ totalBasisPoints: rate, deductedCents: rate * 15, estimatedCents: rate * 6 })
    expect(value.deductedCents + value.estimatedCents).toBe(calculateContributions({
      settings, incomes: [RECEIVED, { ...EXPECTED, receivedOn: TODAY }],
    }).deductedCents)
  })

  it('rounds once with ties up and reports the year of the applied schedule', () => {
    expect(calculateContributions({ settings: SETTINGS, incomes: [{ ...RECEIVED, amountCents: 33_335 }] }).deductedCents).toBe(9_334)
    expect(calculateContributions({
      settings: { ...SETTINGS, incomeTaxIncluded: false, month: '2027-01-01' },
      incomes: [{ ...RECEIVED, amountCents: 250 }],
    })).toMatchObject({ deductedCents: 65, rateYear: 2026, applicableYear: 2027, rateNeedsConfirmation: true })
  })
})

describe('Paris civil dates', () => {
  it.each([
    ['2026-12-31T23:30:00Z', '2027-01-01'],
    ['2026-03-29T00:59:59Z', '2026-03-29'], ['2026-03-29T01:00:00Z', '2026-03-29'],
    ['2026-03-29T22:00:00Z', '2026-03-30'],
    ['2026-10-25T00:59:59Z', '2026-10-25'], ['2026-10-25T01:00:00Z', '2026-10-25'],
    ['2026-10-25T22:59:59Z', '2026-10-25'], ['2026-10-25T23:00:00Z', '2026-10-26'],
  ])('converts %s to %s', (utc, civil) => {
    expect(parisDate(instant(utc))).toBe(civil)
  })
  it('uses the last day of February for a day 31 charge', () => {
    expect(chargeDate({ month: '2026-02-01', day: 31 })).toBe('2026-02-28')
    expect(chargeDate({ month: '2028-02-01', day: 31 })).toBe('2028-02-29')
  })
})
