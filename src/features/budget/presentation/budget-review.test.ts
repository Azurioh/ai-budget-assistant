import { createElement, type ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { readBudget } from '@/features/budget/application/read-budget'
import { CHARGE, DEBIT, NOW, RECEIVED, SAVINGS, SAVINGS_ANSWER, SETTINGS } from '@/features/budget/domain/budget-fixtures'
import { InMemoryBudgetRepository } from '@/features/budget/infrastructure/in-memory-budget.repository'
import { operationNote } from '@/features/budget/presentation/account-operation-display'
import { MonthlyAccountOperations } from '@/features/budget/presentation/account-sections'
import { hasUnsavedFields } from '@/features/budget/presentation/has-unsaved-fields'
import { ledgerParts } from '@/features/budget/presentation/month-ledger'

const noop = () => undefined

async function budgetFixture() {
  const repository = new InMemoryBudgetRepository({
    months: [SETTINGS], incomes: [RECEIVED], charges: [CHARGE], savings: [SAVINGS],
    operations: [
      { ...DEBIT, id: SAVINGS_ANSWER.transactionId, linked: true },
      { ...DEBIT, label: 'VIR SEPA', id: 'personal-debit' },
      { ...DEBIT, label: 'VIR SEPA', id: 'pro-debit', accountKind: 'professional' },
    ],
    corrections: [SAVINGS_ANSWER],
  })
  return readBudget({ repository, clock: { now: () => NOW, monotonicMs: () => 0 } })
}

it('shows linked treatment even when the previous savings answer remains stored', async () => {
  const budget = await budgetFixture()
  expect(operationNote({ operation: budget.operations[0], savings: budget.savings }))
    .toContain('Liée à un revenu ou à une charge')
  expect(budget.operations[0].correction).toEqual(SAVINGS_ANSWER)
})

it('shows received income in the Relevé detail and only the deduction in the running total', async () => {
  const budget = await budgetFixture()
  const contributions = ledgerParts(budget).find(({ id }) => id === 'contributions')
  expect(contributions).toMatchObject({ cents: 42_000, lines: [{ id: 'received', cents: 150_000 }] })
})

it('distinguishes accounts for each transfer question', async () => {
  const budget = await budgetFixture()
  const model: ComponentProps<typeof MonthlyAccountOperations>['model'] = {
    editing: null, pending: false, syncing: null, error: null, notice: null, screen: { current: null },
    getReturnFocus: () => null, open: noop, close: noop, undo: noop, openBalance: async () => {}, change: async () => {},
  }
  const questions = renderToStaticMarkup(createElement(MonthlyAccountOperations, { budget, model }))
  expect(questions.match(/VIR SEPA<\/b><small>[^<]+Compte (?:pro|perso)/g)).toHaveLength(2)
})

it('requires saving changed link fields and ignores the selected candidate', () => {
  const saved = { source: 'Mission', day: '12', amount: '100,00', paid: true }
  const form = new FormData()
  form.set('source', saved.source)
  form.set('day', saved.day)
  form.set('amount', saved.amount)
  form.set('paid', 'on')
  form.set('operation', 'new candidate')
  expect(hasUnsavedFields({ form, saved })).toBe(false)
  form.set('day', '15')
  expect(hasUnsavedFields({ form, saved })).toBe(true)
  form.set('day', saved.day)
  form.delete('paid')
  expect(hasUnsavedFields({ form, saved })).toBe(true)
})
