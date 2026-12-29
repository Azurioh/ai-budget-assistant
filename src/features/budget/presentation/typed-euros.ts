import { z } from 'zod'

const CENTS_PER_EURO = 100
const MAX_CENTS = 1_000_000_000
const AMOUNT_FORMAT = /^(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?:[,.]\d{1,2})?$/
const GROUP_SEPARATOR = /[ \u00a0\u202f]/g

/** Validates and converts an unsigned French or decimal-point amount to safe integer cents. */
export const typedUnsignedEuros = z.string().trim().regex(AMOUNT_FORMAT).transform(toCents)
  .pipe(z.int().min(0))

/** Validates a typed budget amount within the manual-entry limit. */
export const typedEuros = typedUnsignedEuros.pipe(z.int().max(MAX_CENTS))

const BALANCE_FORMAT = new RegExp(`^-?${AMOUNT_FORMAT.source.slice(1)}`)

/** Validates a bank balance with an optional negative sign. */
export const typedBalanceEuros = z.string().trim().regex(BALANCE_FORMAT).transform((amount) =>
  amount.startsWith('-') ? -toCents(amount.slice(1)) : toCents(amount)).pipe(z.int().min(-MAX_CENTS).max(MAX_CENTS))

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
