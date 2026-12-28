import { z } from 'zod'
import type { BudgetCommand } from '@/features/budget/application/budget-command'
import { CERTAINTIES, type Income } from '@/features/budget/domain/budget-records'
import { ACCOUNT_KINDS } from '@/shared/domain/account-kind'

const CENTS_PER_EURO = 100
const MAX_CENTS = 1_000_000_000
const MAX_NAME_LENGTH = 120
const AMOUNT_FORMAT = /^(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?:[,.]\d{1,2})?$/
const GROUP_SEPARATOR = /[ \u00a0\u202f]/g

const form = z.object({
  source: z.string().trim().min(1).max(MAX_NAME_LENGTH).refine((value) => !value.includes('\0')),
  amount: z.string().trim().regex(AMOUNT_FORMAT),
  certainty: z.enum(CERTAINTIES),
  accountKind: z.enum(ACCOUNT_KINDS),
  expectedOn: z.iso.date().refine((value) => !value.startsWith('0000-')),
  received: z.boolean(),
})

type SaveIncome = Extract<BudgetCommand, { action: 'save-income' }>

/** @param params Typed fields, original income and current Paris day.
 * @returns A validated command or field feedback.
 */
export function buildIncomeSave({ data, income, today }: {
  data: unknown
  income: Income | null
  today: string
}): { ok: true; command: SaveIncome; markedReceived: boolean } | { ok: false; amount: boolean; message: string } {
  const result = form.safeParse(data)
  if (!result.success) {
    if (result.error.issues.some(({ path }) => path[0] === 'amount')) {
      return amountError()
    }
    return { ok: false, amount: false, message: 'Vérifie la source et la date attendue.' }
  }
  const { amount, source, certainty, accountKind, expectedOn, received } = result.data
  const [whole, fraction = ''] = amount.replace(GROUP_SEPARATOR, '').split(/[,.]/)
  const amountCents = Number(whole) * CENTS_PER_EURO + Number(fraction.padEnd(2, '0'))
  if (!Number.isSafeInteger(amountCents) || amountCents < 1 || amountCents > MAX_CENTS) {
    return amountError()
  }
  return {
    ok: true,
    command: { action: 'save-income', id: income?.id, fields: {
      source, amountCents, accountKind, certainty: received ? 'sure' : certainty, expectedOn,
      receivedOn: received ? (income?.receivedOn ?? today) : null,
    } },
    markedReceived: received && income?.receivedOn == null,
  }
}

function amountError() {
  return { ok: false, amount: true, message: 'Saisis un montant positif avec deux décimales au maximum, par exemple 450,50.' } as const
}
