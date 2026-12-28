import { describe, expect, it } from 'vitest'
import { CHARGE, CREDIT, DEBIT, EXPECTED, instant, NOW, SAVINGS, SAVINGS_ANSWER } from '@/features/budget/domain/budget-fixtures'
import type { BudgetOperation, OperationCorrection, SavingsAccount } from '@/features/budget/domain/budget-records'
import { suggestLinks } from '@/features/budget/domain/link-suggestions'
import { transferQuestions } from '@/features/budget/domain/transfer-questions'
import { treatOperations } from '@/features/budget/domain/treat-operations'

const TRANSFER = { ...DEBIT, id: 'transfer', label: 'VIR SEPA' }
const treat = (operations: BudgetOperation[], corrections: OperationCorrection[] = [], savings: SavingsAccount[] = [SAVINGS]) =>
  treatOperations({ operations, corrections, savings })

describe('operation treatments', () => {
  it('applies links and owner corrections before automatic detection', () => {
    const urssaf = { ...TRANSFER, label: 'VIR URSSAF' }
    const answer = { ...SAVINGS_ANSWER, transactionId: urssaf.id }
    expect(treat([{ ...urssaf, linked: true }, CREDIT], [answer]).map((row) => row.treatment)).toEqual(['linked', 'not-counted'])
    expect(treat([urssaf, CREDIT], [answer]).map((row) => row.treatment)).toEqual(['savings', 'not-counted'])
    const rows = treat([urssaf, CREDIT])
    expect(rows.map((row) => row.treatment)).toEqual(['contribution-payment', 'not-counted'])
    expect(transferQuestions({ monthlyOperations: rows, history: [], suggestions: [], savings: [] })).toEqual([])
  })

  it('matches two identical transfers once each using stable identifiers', () => {
    const rows = [TRANSFER, { ...TRANSFER, id: 'a' }, CREDIT, { ...CREDIT, id: 'b' }]
    expect(treat(rows).map((row) => row.treatment)).toEqual(Array(4).fill('internal-transfer'))
    expect(treat(rows.slice(0, 3).toReversed()).map((row) => row.treatment))
      .toEqual(['internal-transfer', 'internal-transfer', 'awaiting-answer'])
  })

  it.each([
    { days: 3, effectiveOn: '2026-10-02', treatment: 'internal-transfer' },
    { days: 4, effectiveOn: '2026-10-03', treatment: 'awaiting-answer' },
  ])('pairs across the month boundary at $days days', ({ effectiveOn, treatment }) => {
    expect(treat([{ ...TRANSFER, effectiveOn: '2026-09-29' }, { ...CREDIT, effectiveOn }])[0]?.treatment).toBe(treatment)
  })

  it('uses the nearer debit first and reconsiders its partner when corrected', () => {
    const other = { ...TRANSFER, id: 'a', effectiveOn: '2026-10-12' }
    expect(treat([other, TRANSFER, CREDIT]).map((row) => row.treatment))
      .toEqual(['awaiting-answer', 'internal-transfer', 'internal-transfer'])
    const correction = { ...SAVINGS_ANSWER, transactionId: TRANSFER.id, treatment: 'own-account', savingsAccountId: null } as const
    expect(treat([TRANSFER, CREDIT], [correction]).map((row) => row.treatment)).toEqual(['own-account', 'not-counted'])
  })

  it.each(['CB', 'CARTE', 'CARD'])('excludes %s payments from pairing and transfer questions', (word) => {
    expect(treat([{ ...TRANSFER, label: `${word} VIR LIVRET` }, CREDIT]).map((row) => row.treatment))
      .toEqual(['spending', 'not-counted'])
  })

  it('uses complete words and the whole savings name, asks only about booked EUR debits', () => {
    const labels = ['VIREMENTS', 'SUPERURSSAF', 'Projet', 'PÔLE PROJET ÉTÉ', 'VIR SEPA', 'VIR SEPA', 'VIR SEPA']
    const operations = labels.map((label, index): BudgetOperation => ({
      ...TRANSFER, id: String(index), label, currency: index === 5 ? 'USD' : 'EUR', status: index === 6 ? 'pending' : 'booked',
    }))
    expect(treat(operations).map((row) => row.treatment))
      .toEqual(['spending', 'spending', 'spending', 'awaiting-answer', 'awaiting-answer', 'spending', 'spending'])
  })
})

describe('link suggestions', () => {
  it('assigns the nearest payment once across multiple candidates and charges', () => {
    const first = { ...DEBIT, id: 'first', effectiveOn: '2026-10-10' }
    const nearer = { ...DEBIT, id: 'nearer' }
    const charge = { ...CHARGE, day: 14, amountCents: DEBIT.amountCents }
    const second = { ...charge, id: 'second', day: 13 }
    expect(suggestLinks({ incomes: [], charges: [charge], operations: treat([first, nearer]) })).toEqual([
      { kind: 'charge', recordId: charge.id, transactionId: nearer.id },
    ])
    expect(suggestLinks({ incomes: [], charges: [second, charge], operations: treat([nearer]) })).toEqual([
      { kind: 'charge', recordId: charge.id, transactionId: nearer.id },
    ])
  })

  it('excludes pending, linked, non-EUR, corrected, paired and URSSAF operations', () => {
    const charge = { ...CHARGE, day: 14, amountCents: DEBIT.amountCents }
    const candidates = [
      { ...DEBIT, id: 'pending', status: 'pending' },
      { ...DEBIT, id: 'linked', linked: true },
      { ...DEBIT, id: 'fx', currency: 'USD' },
      { ...DEBIT, id: 'urssaf', label: 'URSSAF' },
      { ...TRANSFER, id: 'corrected' },
      TRANSFER, CREDIT,
    ] satisfies BudgetOperation[]
    expect(suggestLinks({
      incomes: [], charges: [charge], operations: treat(candidates, [{ ...SAVINGS_ANSWER, transactionId: 'corrected' }]),
    })).toEqual([])
  })

  it('allows an income credit only on the matching kind within ten days', () => {
    const credit = { ...CREDIT, amountCents: EXPECTED.amountCents, effectiveOn: '2026-10-20' }
    const wrongKind = { ...credit, id: 'wrong', accountKind: 'personal', effectiveOn: EXPECTED.expectedOn } as const
    expect(suggestLinks({ incomes: [EXPECTED], charges: [], operations: treat([credit, wrongKind]) })).toEqual([
      { kind: 'income', recordId: EXPECTED.id, transactionId: credit.id },
    ])
    expect(suggestLinks({
      incomes: [EXPECTED], charges: [], operations: treat([{ ...credit, effectiveOn: '2026-10-19' }]),
    })).toEqual([])
  })
})

describe('transfer questions', () => {
  it.each(['spending', 'own-account', 'savings'] as const)('suggests the latest %s answer across dates and references', (treatment) => {
    const next = { ...TRANSFER, label: 'VIR CAFÉ REF882 14-10-2026' }
    const older = { ...next, id: 'older', label: 'VIR CAFE REF473 10-09-2026' }
    const latest = { ...next, id: 'latest', label: 'vir café REF826 02-10-2026' }
    const answer = { ...SAVINGS_ANSWER, transactionId: latest.id, treatment, savingsAccountId: treatment === 'savings' ? SAVINGS.id : null }
    const history = treat([latest, older], [
      answer,
      { ...SAVINGS_ANSWER, transactionId: older.id, answeredAt: instant('2026-09-10T07:00:00Z') },
    ])
    expect(transferQuestions({ monthlyOperations: treat([next]), history, suggestions: [], savings: [SAVINGS] })).toEqual([
      { transactionId: next.id, suggestion: { treatment, savingsAccountId: answer.savingsAccountId } },
    ])
  })

  it('suppresses generic labels, deleted savings accounts, and operations offered as links', () => {
    const named = { ...TRANSFER, id: 'named', label: 'VIR PROJET ETE' }
    const generic = { ...TRANSFER, id: 'generic', label: 'VIR SEPA 123' }
    const history = treat([{ ...generic, id: 'old-generic' }, { ...named, id: 'old-named' }], [
      { ...SAVINGS_ANSWER, transactionId: 'old-named' },
      { ...SAVINGS_ANSWER, transactionId: 'old-generic' },
    ])
    expect(transferQuestions({
      monthlyOperations: treat([named, generic]), history, suggestions: [], savings: [{ ...SAVINGS, deletedAt: NOW }],
    })).toEqual([{ transactionId: named.id, suggestion: null }, { transactionId: generic.id, suggestion: null }])
    expect(transferQuestions({
      monthlyOperations: treat([named, generic]), history: [], savings: [SAVINGS],
      suggestions: [{ kind: 'charge', recordId: CHARGE.id, transactionId: generic.id }],
    })).toEqual([{ transactionId: named.id, suggestion: { treatment: 'savings', savingsAccountId: SAVINGS.id } }])
  })
})
