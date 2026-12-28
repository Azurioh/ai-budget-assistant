import { z } from 'zod'

const CENTS_PER_EURO = 100
const MAX_CENTS = 1_000_000_000
const AMOUNT_FORMAT = /^(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?:[,.]\d{1,2})?$/
const GROUP_SEPARATOR = /[ \u00a0\u202f]/g

/** Validates and converts a French or decimal-point amount to integer cents. */
export const typedEuros = z.string().trim().regex(AMOUNT_FORMAT).transform(toCents)
  .pipe(z.int().min(0).max(MAX_CENTS))

/** @param cents The exact integer amount.
 * @returns Euros with a decimal comma for editing.
 */
export function editableEuros(cents: number) {
  return (cents / CENTS_PER_EURO).toFixed(2).replace('.', ',')
}

function toCents(amount: string) {
  const [whole, fraction = ''] = amount.replace(GROUP_SEPARATOR, '').split(/[,.]/)
  return Number(whole) * CENTS_PER_EURO + Number(fraction.padEnd(2, '0'))
}
