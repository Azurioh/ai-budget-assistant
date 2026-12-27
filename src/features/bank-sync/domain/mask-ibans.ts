const IBAN_START = /(?<![A-Za-z0-9])[A-Za-z]{2}\d{2}/gu
// Electronic lengths from SWIFT's IBAN Registry, release 103.
const COUNTRY_LENGTHS: Readonly<Record<string, number | undefined>> = {
  AD: 24, AE: 23, AL: 28, AT: 20, AZ: 28, BA: 20, BE: 16, BG: 22,
  BH: 22, BI: 27, BR: 29, BY: 28, CH: 21, CR: 22, CY: 28, CZ: 24,
  DE: 22, DJ: 27, DK: 18, DO: 28, EE: 20, EG: 29, ES: 24, FI: 18,
  FK: 18, FO: 18, FR: 27, GB: 22, GE: 22, GI: 23, GL: 18, GR: 27,
  GT: 28, HN: 28, HR: 21, HU: 28, IE: 22, IL: 23, IQ: 23, IS: 26,
  IT: 27, JO: 30, KW: 30, KZ: 20, LB: 28, LC: 32, LI: 21, LT: 20,
  LU: 20, LV: 21, LY: 25, MC: 27, MD: 24, ME: 22, MK: 19, MN: 20,
  MR: 27, MT: 31, MU: 30, NI: 28, NL: 18, NO: 15, OM: 23, PK: 24,
  PL: 28, PS: 29, PT: 25, QA: 29, RO: 24, RS: 22, RU: 33, SA: 24,
  SC: 31, SD: 18, SE: 24, SI: 19, SK: 24, SM: 27, SO: 23, ST: 25,
  SV: 28, TL: 23, TN: 24, TR: 26, UA: 29, VA: 22, VG: 24, XK: 20,
  YE: 30,
}
const IBAN_PREFIX_LENGTH = 4
const CHECKSUM_MODULUS = 97
const LETTER_OFFSET = 55
const DIGIT_OFFSET = 48
const LETTER_START = 65
const LAST_FOUR = -4
const ALPHANUMERIC = /[A-Za-z0-9]/u
const SPACE = /\p{Zs}/u

function validChecksum(iban: string): boolean {
  const rearranged = iban.slice(IBAN_PREFIX_LENGTH) + iban.slice(0, IBAN_PREFIX_LENGTH)
  let remainder = 0

  for (const character of rearranged) {
    const code = character.charCodeAt(0)
    if (code >= LETTER_START) {
      remainder = (remainder * 100 + code - LETTER_OFFSET) % CHECKSUM_MODULUS
    } else {
      remainder = (remainder * 10 + code - DIGIT_OFFSET) % CHECKSUM_MODULUS
    }
  }

  return remainder === 1
}

function findIban(params: { text: string; start: number; prefix: string }) {
  const { text, start, prefix } = params
  const length = COUNTRY_LENGTHS[prefix.slice(0, 2)]
  if (length === undefined) {
    return null
  }
  let iban = prefix

  for (let index = start; index < text.length && iban.length < length; index++) {
    const character = text.charAt(index)
    if (SPACE.test(character)) {
      continue
    }
    if (!ALPHANUMERIC.test(character)) {
      return null
    }

    iban += character.toUpperCase()
    const end = index + 1
    if (iban.length === length && !ALPHANUMERIC.test(text.charAt(end)) && validChecksum(iban)) {
      return { end, lastFour: iban.slice(LAST_FOUR) }
    }
  }

  return null
}

/**
 * Masks checksum-valid IBANs in text while keeping the final four characters.
 * @param text The original label, name, reference or operation code.
 * @returns Plain text with any detected IBAN replaced.
 */
export function maskIbans(text: string): string {
  let cursor = 0
  let masked = ''

  for (const matchStart of text.matchAll(IBAN_START)) {
    const { index } = matchStart
    if (index < cursor) {
      continue
    }
    const prefix = matchStart[0].toUpperCase()
    const match = findIban({ text, start: index + prefix.length, prefix })
    if (match !== null) {
      masked += text.slice(cursor, index) + `[IBAN …${match.lastFour}]`
      cursor = match.end
    }
  }

  return masked + text.slice(cursor)
}
