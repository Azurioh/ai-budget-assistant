import type { SavingsAccount } from '@/features/budget/domain/budget-records'

const CARD_WORDS = new Set(['CB', 'CARTE', 'CARD'])
const TRANSFER_WORDS = new Set(['VIR', 'VIRT', 'VIREMENT', 'LIVRET', 'LDD', 'LDDS', 'LEP', 'PEL', 'CEL', 'EPARGNE'])
const MIN_SAVINGS_NAME_LETTERS = 3

function words(label: string | null): string[] {
  return label?.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase().match(/[\p{L}\p{N}]+/gu) ?? []
}

/** @param label A bank label.
 * @returns Whether it contains a whole card-payment word.
 */
export function isCardPayment(label: string | null): boolean {
  return words(label).some((word) => CARD_WORDS.has(word))
}

/** @param label A bank label.
 * @returns Whether it contains the whole word URSSAF.
 */
export function namesUrssaf(label: string | null): boolean {
  return words(label).includes('URSSAF')
}

/** @param params A bank label and a candidate savings account.
 * @returns Whether the complete active account name appears as consecutive words.
 */
export function namesSavingsAccount(params: { label: string | null; account: SavingsAccount }): boolean {
  const { account, label } = params
  const name = words(account.name).join(' ')
  const letters = name.match(/\p{L}/gu)?.length ?? 0
  return account.deletedAt === null && letters >= MIN_SAVINGS_NAME_LETTERS
    && ` ${words(label).join(' ')} `.includes(` ${name} `)
}

/** @param params The bank label and known savings accounts.
 * @returns Whether the label signals a transfer that needs an answer.
 */
export function looksLikeTransfer(params: { label: string | null; savings: readonly SavingsAccount[] }): boolean {
  const { label, savings } = params
  return !isCardPayment(label) && (words(label).some((word) => TRANSFER_WORDS.has(word))
    || savings.some((account) => namesSavingsAccount({ label, account })))
}

/** @param label The original operation label.
 * @returns A reusable label with numeric references removed, or null for a generic label.
 */
export function reusableLabel(label: string | null): string | null {
  const simplified = words(label).filter((word) => !/\p{N}/u.test(word))
  if (simplified.every((word) => word === 'SEPA' || TRANSFER_WORDS.has(word))) {
    return null
  }
  return simplified.join(' ')
}
