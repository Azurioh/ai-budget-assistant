import type { BudgetMonth, BudgetOperation, FixedCharge, Income, OperationCorrection, SavingsAccount } from '@/features/budget/domain/budget-records'
import { dateFromEpoch } from '@/shared/providers/real-date.provider'

/** Turns fixture timestamps into clock instants. */
export function instant(iso: string): Date {
  return dateFromEpoch(Date.parse(iso))
}

/** The worked example's civil date. */
export const TODAY = '2026-10-14'
/** The worked example's opening instant. */
export const NOW = instant('2026-10-14T12:00:00Z')
/** The worked example's settings. */
export const SETTINGS: BudgetMonth = {
  month: '2026-10-01', activity: 'bnc', incomeTaxIncluded: true, plannedSavingsCents: 20_000, createdAt: NOW,
}
/** An ordinary debit eligible for budget calculation. */
export const DEBIT: BudgetOperation = {
  id: 'debit', accountId: 'checking', accountKind: 'personal', status: 'booked', amountCents: 4_560,
  currency: 'EUR', direction: 'debit', effectiveOn: TODAY, label: 'CB ACHAT', firstSeenAt: NOW, linked: false,
}
/** An ordinary credit on a second account. */
export const CREDIT: BudgetOperation = {
  ...DEBIT, id: 'credit', accountId: 'professional', accountKind: 'professional', direction: 'credit', label: 'CLIENT',
}
/** The worked example's received professional income. */
export const RECEIVED: Income = {
  id: 'professional-income', source: 'Mission', amountCents: 150_000, accountKind: 'professional',
  certainty: 'sure', expectedOn: '2026-10-06', receivedOn: '2026-10-06', createdAt: NOW, transactionId: 'earnings',
}
/** The worked example's unreceived sure income. */
export const EXPECTED: Income = {
  ...RECEIVED, id: 'expected', source: 'Mission suivante', amountCents: 60_000, expectedOn: '2026-10-30',
  receivedOn: null, transactionId: null,
}
/** A fixed charge. */
export const CHARGE: FixedCharge = {
  id: 'charge', month: SETTINGS.month, name: 'Loyer', amountCents: 64_000, day: 1, paidOn: null, transactionId: null,
}
/** An active savings account. */
export const SAVINGS: SavingsAccount = {
  id: 'savings', name: 'Projet Été', balanceCents: 0, balanceUpdatedOn: TODAY, deletedAt: null,
}
/** An owner correction for the example's savings account. */
export const SAVINGS_ANSWER: OperationCorrection = {
  transactionId: 'savings-debit', treatment: 'savings', savingsAccountId: SAVINGS.id, answeredAt: NOW,
}
