import type { OperationCorrection, SavingsAccount } from '@/features/budget/domain/budget-records'
import type { LinkSuggestion } from '@/features/budget/domain/link-suggestions'
import { namesSavingsAccount, reusableLabel } from '@/features/budget/domain/operation-label'
import type { TreatedOperation } from '@/features/budget/domain/treat-operations'

type Answer = Pick<OperationCorrection, 'treatment' | 'savingsAccountId'>

/** @param params Monthly candidates, historical treated operations, and suggested links.
 * @returns Questions and their optional prior answer or matching savings account.
 */
export function transferQuestions(params: {
  monthlyOperations: readonly TreatedOperation[]
  history: readonly TreatedOperation[]
  suggestions: readonly LinkSuggestion[]
  savings: readonly SavingsAccount[]
}) {
  const used = new Set(params.suggestions.map((suggestion) => suggestion.transactionId))
  const latest = new Map<string, OperationCorrection>()
  for (const operation of params.history) {
    const key = answerKey(operation)
    const correction = operation.correction
    if (key === null || correction === null) {
      continue
    }
    const previous = latest.get(key)
    if (previous === undefined || correction.answeredAt > previous.answeredAt
      || (+correction.answeredAt === +previous.answeredAt && correction.transactionId > previous.transactionId)) {
      latest.set(key, correction)
    }
  }

  const questions = []
  for (const operation of params.monthlyOperations) {
    if (operation.treatment !== 'awaiting-answer' || used.has(operation.id)) {
      continue
    }
    const key = answerKey(operation)
    const previous = key === null ? undefined : latest.get(key)
    const suggestion = suggestAnswer({ operation, previous, savings: params.savings })
    questions.push({ transactionId: operation.id, suggestion })
  }
  return questions
}

function answerKey(operation: TreatedOperation): string | null {
  const label = reusableLabel(operation.label)
  return label === null ? null : `${operation.accountId}:${operation.direction}:${label}`
}

function suggestAnswer(params: {
  operation: TreatedOperation
  previous: OperationCorrection | undefined
  savings: readonly SavingsAccount[]
}): Answer | null {
  const { operation, previous, savings } = params
  if (previous !== undefined) {
    const { treatment, savingsAccountId } = previous
    const eligible = treatment === 'savings' || treatment === 'own-account' || treatment === 'spending'
    const accountAvailable = savingsAccountId === null
      || savings.some((account) => account.id === savingsAccountId && account.deletedAt === null)
    return eligible && accountAvailable ? { treatment, savingsAccountId } : null
  }
  if (answerKey(operation) === null) {
    return null
  }
  const account = savings.find((candidate) => namesSavingsAccount({ label: operation.label, account: candidate }))
  return account === undefined ? null : { treatment: 'savings', savingsAccountId: account.id }
}
