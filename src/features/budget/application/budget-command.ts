import type { BudgetVersion } from '@/features/budget/application/budget-version'
import type {
  AccountBalance, BudgetMonth, FixedCharge, Income, OperationCorrection, SavingsAccount,
} from '@/features/budget/domain/budget-records'

type IncomeFields = Pick<Income, 'source' | 'amountCents' | 'accountKind' | 'certainty' | 'expectedOn' | 'receivedOn'>
type ChargeFields = Pick<FixedCharge, 'name' | 'amountCents' | 'day' | 'paidOn'>
type SavingsFields = Pick<SavingsAccount, 'name' | 'balanceCents'>
type CorrectionFields = Pick<OperationCorrection, 'treatment' | 'savingsAccountId'>

/** Validated actions available through the budget write server function. */
export type BudgetCommand =
  | { action: 'save-settings'; activity?: BudgetMonth['activity']; incomeTaxIncluded?: boolean; plannedSavingsCents?: number }
  | { action: 'save-income'; id?: string; fields: IncomeFields }
  | { action: 'restore-income'; record: Income }
  | { action: 'undo-report-income'; id: string }
  | { action: 'delete-income' | 'report-income' | 'unlink-income'; id: string }
  | { action: 'unlink-historical-income'; id: string; accountId: string; transactionId: string }
  | { action: 'link-income'; id: string; transactionId: string }
  | { action: 'save-charge'; id?: string; fields: ChargeFields }
  | { action: 'restore-charge'; record: FixedCharge }
  | { action: 'delete-charge' | 'unlink-charge'; id: string }
  | { action: 'link-charge'; id: string; transactionId: string }
  | { action: 'save-savings'; id?: string; fields: SavingsFields }
  | { action: 'restore-savings'; record: SavingsAccount }
  | { action: 'delete-savings'; id: string }
  | { action: 'correct-operation'; transactionId: string; correction: CorrectionFields | null }
  | { action: 'restore-correction'; record: OperationCorrection }
  | { action: 'create-savings-answer'; transactionId: string; fields: SavingsFields }
  | { action: 'undo-savings-answer'; transactionId: string; savingsId: string; previous: OperationCorrection | null }
  | { action: 'save-balance'; accountId: string; balanceCents: number; referenceSyncAt: Date }
  | { action: 'restore-balance'; record: AccountBalance }
  | { action: 'delete-balance'; accountId: string }

/** Stable refusals safe to return to the client. */
export type BudgetRefusal =
  'INVALID_INPUT' | 'STALE_BUDGET' | 'CREATION_KEY_REUSED' | 'INCOME_OUTSIDE_MONTH' | 'RECORD_NOT_FOUND' | 'OPERATION_NOT_FOUND' | 'OPERATION_PENDING' | 'OPERATION_NON_EUR'
  | 'OPERATION_WRONG_DIRECTION' | 'OPERATION_WRONG_ACCOUNT' | 'OPERATION_ALREADY_LINKED' | 'OPERATION_LINKED'
  | 'OPERATION_CONTRIBUTION_PAYMENT' | 'OPERATION_OUTSIDE_WINDOW' | 'AMOUNT_OUT_OF_RANGE' | 'LINK_LOCKED'
  | 'SAVINGS_ACCOUNT_NOT_FOUND' | 'ACCOUNT_NOT_FOUND' | 'SYNC_REFERENCE_INVALID' | 'BUDGET_DATA_UNAVAILABLE'

/** Typed records that can be returned as undo data. */
export type BudgetRecord = BudgetMonth | Income | FixedCharge | SavingsAccount | OperationCorrection | AccountBalance

/** A write's undo data or its public refusal. */
export type BudgetWriteOutcome =
  | { ok: true; previous: BudgetRecord | null; record: BudgetRecord | null; contributionDeltaCents?: number; previousCorrection?: OperationCorrection | null }
  | { ok: false; code: BudgetRefusal }

/** Undo data with the exact revision the inverse must use. */
export type BudgetWriteResult = Extract<BudgetWriteOutcome, { ok: false }>
  | (Extract<BudgetWriteOutcome, { ok: true }> & { version: BudgetVersion })
