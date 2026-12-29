import type { BudgetOperation, SavingsAccount } from '@/features/budget/domain/budget-records'
import type { TreatedOperation } from '@/features/budget/domain/treat-operations'
import { formatFrenchMoney } from '@/shared/format/french-format'

const TREATMENT_LABELS: Record<TreatedOperation['treatment'], string> = {
  spending: 'Dépense, déduite du reste',
  refund: 'Remboursement, réduit les dépenses',
  'own-account': 'Virement vers un autre de mes comptes, hors dépenses',
  savings: 'Épargne, hors dépenses',
  'contribution-payment': 'Cotisations, déjà mises de côté',
  'not-counted': 'Crédit hors calcul',
  linked: 'Liée à un revenu ou à une charge',
  'internal-transfer': 'Virement interne détecté, hors dépenses',
  'awaiting-answer': 'Virement compté comme une dépense pour l’instant',
}

/** @param operation The bank operation.
 * @returns The signed, localized bank amount.
 */
export function operationAmount(operation: BudgetOperation) {
  const cents = operation.direction === 'debit' ? -operation.amountCents : operation.amountCents
  return formatFrenchMoney({ cents, currency: operation.currency })
}

/** @param params The treated bank operation and available savings accounts.
 * @returns An explanation of how the operation is counted and any reason it cannot change.
 */
export function operationNote({ operation, savings }: { operation: TreatedOperation; savings: SavingsAccount[] }) {
  const name = savings.find(({ id }) => id === operation.correction?.savingsAccountId)?.name
  const budgetTreatment = operation.treatment === 'savings' && name ? `Épargne (${name}), hors dépenses` : TREATMENT_LABELS[operation.treatment]
  const treatment = operation.currency === 'EUR' ? budgetTreatment : 'Devise étrangère, hors calcul'
  if (operation.status === 'pending') {
    return `En attente · ${treatment} · Modifiable après comptabilisation`
  }
  if (operation.linked) {
    return `${treatment} · Retire le lien pour la modifier`
  }
  return treatment
}

/** @param operation The bank operation's account.
 * @returns The account qualifier for matching otherwise identical operations.
 */
export function operationAccount(operation: Pick<BudgetOperation, 'accountKind'>): string {
  return operation.accountKind === 'professional' ? 'Compte pro' : 'Compte perso'
}
