import { z } from 'zod'
import type { BudgetCommand } from '@/features/budget/application/budget-command'
import type { FixedCharge } from '@/features/budget/domain/budget-records'
import { typedEuros } from '@/features/budget/presentation/typed-euros'

const MAX_NAME_LENGTH = 120
const LAST_RECURRING_DAY = 31
const DAY_FORMAT = /^[0-9]{1,2}$/

const chargeFields = z.object({
  name: z.string().trim().min(1).max(MAX_NAME_LENGTH).refine((value) => !value.includes('\0')),
  amount: typedEuros.refine((value) => value > 0),
  day: z.string().trim().regex(DAY_FORMAT).transform(Number).pipe(z.int().min(1).max(LAST_RECURRING_DAY)),
  paid: z.boolean(),
})

const FIELD_MESSAGES = {
  name: 'Saisis un nom de 1 à 120 caractères.',
  amount: 'Saisis un montant positif avec deux décimales au maximum, par exemple 450,50.',
  day: 'Saisis un jour compris entre 1 et 31.',
}
type ChargeField = keyof typeof FIELD_MESSAGES
type SaveCharge = Extract<BudgetCommand, { action: 'save-charge' }>

/** @param params Typed fields, original charge and current Paris day.
 * @returns A validated command or field feedback.
 */
export function buildChargeSave({ data, charge, today }: {
  data: unknown
  charge: FixedCharge | null
  today: string
}): { ok: true; command: SaveCharge } | { ok: false; field: ChargeField; message: string } {
  const result = chargeFields.safeParse(data)
  if (!result.success) {
    const field = result.error.issues[0]?.path[0]
    if (field === 'amount' || field === 'day') {
      return { ok: false, field, message: FIELD_MESSAGES[field] }
    }
    return { ok: false, field: 'name', message: FIELD_MESSAGES.name }
  }
  const { name, amount, day, paid } = result.data
  return {
    ok: true,
    command: { action: 'save-charge', id: charge?.id, fields: {
      name, amountCents: amount, day, paidOn: paid ? (charge?.paidOn ?? today) : null,
    } },
  }
}
