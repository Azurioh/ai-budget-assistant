const DECIMAL_AMOUNT = /^-?(\d+)(?:\.(\d+))?$/u
const LEADING_ZEROES = /^0+(?=\d)/u
const NONZERO_DIGIT = /[1-9]/u
const DECIMAL_PLACES = 2
const MAX_CENTS = String(Number.MAX_SAFE_INTEGER)

/**
 * Reads the absolute amount in hundredths, without floating-point arithmetic.
 * @param amount The decimal amount from the bank.
 * @returns Integer hundredths, or null for invalid or unsafe input.
 */
export function parseAmountCents(amount: string): number | null {
  const match = DECIMAL_AMOUNT.exec(amount)
  const whole = match?.[1]
  if (whole === undefined) {
    return null
  }

  const fraction = match?.[2] ?? ''
  if (NONZERO_DIGIT.test(fraction.slice(DECIMAL_PLACES))) {
    return null
  }

  const hundredths = fraction.slice(0, DECIMAL_PLACES).padEnd(DECIMAL_PLACES, '0')
  const cents = (whole + hundredths).replace(LEADING_ZEROES, '')
  if (cents.length > MAX_CENTS.length || (cents.length === MAX_CENTS.length && cents > MAX_CENTS)) {
    return null
  }

  return Number(cents)
}
