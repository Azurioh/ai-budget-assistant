import type { AccountKind } from '@/shared/domain/account-kind'

/** Activities supported by the contribution schedule. */
export const ACTIVITIES = ['bnc', 'cipav', 'bic-services', 'sales'] as const

/** Certainty levels for planned income. */
export const CERTAINTIES = ['sure', 'probable', 'uncertain'] as const

/** Owner-selectable operation treatments. */
export const CORRECTION_TREATMENTS = ['spending', 'own-account', 'savings', 'contribution-payment', 'refund', 'not-counted'] as const

/** Monthly settings, independent from prior months. */
export interface BudgetMonth {
  month: string
  activity: (typeof ACTIVITIES)[number]
  incomeTaxIncluded: boolean
  plannedSavingsCents: number
  createdAt: Date
}

/** One typed income, optionally linked to a credit. */
export interface Income {
  id: string
  source: string
  amountCents: number
  accountKind: AccountKind
  certainty: (typeof CERTAINTIES)[number]
  expectedOn: string
  receivedOn: string | null
  transactionId: string | null
  createdAt: Date
}

/** One monthly charge, optionally linked to a debit. */
export interface FixedCharge {
  id: string
  month: string
  name: string
  amountCents: number
  day: number
  paidOn: string | null
  transactionId: string | null
}

/** A typed savings account. Deletion preserves historical answers. */
export interface SavingsAccount {
  id: string
  name: string
  balanceCents: number
  balanceUpdatedOn: string
  deletedAt: Date | null
}

/** One booked or pending bank operation available to the budget. */
export interface BudgetOperation {
  id: string
  accountId: string
  accountKind: AccountKind
  status: 'booked' | 'pending'
  amountCents: number
  currency: string
  direction: 'credit' | 'debit'
  effectiveOn: string
  label: string | null
  firstSeenAt: Date
  linked: boolean
}

/** An explicit owner answer for a booked operation. */
export interface OperationCorrection {
  transactionId: string
  treatment: (typeof CORRECTION_TREATMENTS)[number]
  savingsAccountId: string | null
  answeredAt: Date
}

/** A manual balance anchored to the sync available when the dialog opened. */
export interface AccountBalance {
  accountId: string
  balanceCents: number
  typedAt: Date
  referenceSyncAt: Date
}

/** A current account and its latest successful sync. */
export interface CurrentAccount {
  id: string
  kind: AccountKind
  lastBookedSyncAt: Date | null
}
