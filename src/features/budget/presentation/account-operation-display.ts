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
  const pending = operation.status === 'pending'
  if (operation.currency !== 'EUR') {
    return `${pending ? 'En attente · ' : ''}Devise étrangère, hors calcul · Traitement non modifiable`
  }
  const name = savings.find(({ id }) => id === operation.correction?.savingsAccountId)?.name
  const treatment = operation.treatment === 'savings' && name ? `Épargne (${name}), hors dépenses` : TREATMENT_LABELS[operation.treatment]
  if (pending) {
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

const TREATMENT_TAGS: Record<TreatedOperation['treatment'], string | null> = {
  spending: null,
  refund: 'Remboursement',
  'own-account': 'Entre mes comptes',
  savings: 'Épargne',
  'contribution-payment': 'Cotisations',
  'not-counted': 'Hors calcul',
  linked: 'Liée',
  'internal-transfer': 'Entre mes comptes',
  'awaiting-answer': 'À classer',
}

/** @param params Operation and whether a charge or income can be linked.
 * @returns The compact treatment label, with precedence for actionable bank states.
 */
export function operationTag({ operation, suggestedLink }: { operation: TreatedOperation; suggestedLink: boolean }) {
  if (operation.status === 'pending') {
    return 'En attente'
  }
  if (operation.currency !== 'EUR') {
    return 'Devise étrangère'
  }
  return suggestedLink ? 'Lien à confirmer' : TREATMENT_TAGS[operation.treatment]
}

/** @param operation The bank operation.
 * @returns Whether its treatment can be changed through the account dialog.
 */
export function canEditOperation(operation: TreatedOperation) {
  return operation.status === 'booked' && !operation.linked && operation.currency === 'EUR'
}
