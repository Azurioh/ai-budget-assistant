import type { BankOperation } from '@/features/bank-sync/domain/bank-operation'

// SWIFT IBAN Registry release 103, with consecutive runs of the same type combined.
// In the BBAN notation, n = digits, a = letters, c = alphanumeric.
const BBAN_FORMATS = {
  AD: '8!n12!c', AE: '19!n', AL: '8!n16!c', AT: '16!n', AZ: '4!a20!c',
  BA: '16!n', BE: '12!n', BG: '4!a6!n8!c', BH: '4!a14!c', BI: '23!n',
  BR: '8!c15!n2!c', BY: '4!c4!n16!c', CH: '5!n12!c', CR: '18!n', CY: '8!n16!c',
  CZ: '20!n', DE: '18!n', DJ: '23!n', DK: '14!n', DO: '4!c20!n',
  EE: '16!n', EG: '25!n', ES: '20!n', FI: '14!n', FK: '2!a12!n',
  FO: '14!n', FR: '10!n11!c2!n', GB: '4!a14!n', GE: '2!a16!n', GI: '4!a15!c',
  GL: '14!n', GR: '7!n16!c', GT: '24!c', HN: '4!a20!n', HR: '17!n',
  HU: '24!n', IE: '4!a14!n', IL: '19!n', IQ: '4!a15!n', IS: '22!n',
  IT: '1!a10!n12!c', JO: '4!a4!n18!c', KW: '4!a22!c', KZ: '3!n13!c', LB: '4!n20!c',
  LC: '4!a24!c', LI: '5!n12!c', LT: '16!n', LU: '3!n13!c', LV: '4!a13!c',
  LY: '21!n', MC: '10!n11!c2!n', MD: '20!c', ME: '18!n', MK: '3!n10!c2!n',
  MN: '16!n', MR: '23!n', MT: '4!a5!n18!c', MU: '4!a19!n3!a', NI: '4!a20!n',
  NL: '4!a10!n', NO: '11!n', OM: '3!n16!c', PK: '4!a16!c', PL: '24!n',
  PS: '4!a21!c', PT: '21!n', QA: '4!a21!c', RO: '4!a16!c', RS: '18!n',
  RU: '14!n15!c', SA: '2!n18!c', SC: '4!a20!n3!a', SD: '14!n', SE: '20!n',
  SI: '15!n', SK: '20!n', SM: '1!a10!n12!c', SO: '19!n', ST: '21!n',
  SV: '4!a20!n', TL: '19!n', TN: '20!n', TR: '6!n16!c', UA: '6!n19!c',
  VA: '18!n', VG: '4!a16!n', XK: '16!n', YE: '4!a4!n18!c',
} as const
const CHARACTER_CLASSES = { n: '[0-9]', a: '[A-Z]', c: '[A-Z0-9]' } as const
const BBAN_RUN = /(\d+)!([nac])/gu
const SPACE = /[\s\u0085]/u
const IBAN_START = new RegExp(`([A-Za-z])${SPACE.source}*([A-Za-z])${SPACE.source}*(\\d)${SPACE.source}*(\\d)`, 'gu')
const IBAN_PREFIX_LENGTH = 4
const CHECKSUM_MODULUS = 97
const LETTER_OFFSET = 55
const DIGIT_OFFSET = 48
const LETTER_START = 65
const LAST_FOUR = -4
const ALPHANUMERIC = /[A-Za-z0-9]/u

function compileBbanFormat(format: string) {
  let length = IBAN_PREFIX_LENGTH
  const pattern = format.replace(BBAN_RUN, (_run, count: string, type: keyof typeof CHARACTER_CLASSES) => {
    length += Number(count)
    return `${CHARACTER_CLASSES[type]}{${count}}`
  })
  return { length, pattern: new RegExp(`^${pattern}$`, 'u') }
}

const COUNTRY_FORMATS = new Map(Object.entries(BBAN_FORMATS).map(([country, format]) => [country, compileBbanFormat(format)]))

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
  const format = COUNTRY_FORMATS.get(prefix.slice(0, 2))
  if (format === undefined) {
    return null
  }
  let iban = prefix

  for (let index = start; index < text.length && iban.length < format.length; index++) {
    const character = text.charAt(index)
    if (SPACE.test(character)) {
      continue
    }
    if (!ALPHANUMERIC.test(character)) {
      return null
    }

    iban += character.toUpperCase()
    const end = index + 1
    if (iban.length === format.length && format.pattern.test(iban.slice(IBAN_PREFIX_LENGTH)) && validChecksum(iban)) {
      return { end, lastFour: iban.slice(LAST_FOUR) }
    }
  }

  return null
}

/**
 * Masks IBANs matching their national format and checksum, keeping the final four characters.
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
    const [original, firstLetter, secondLetter, firstDigit, secondDigit] = matchStart
    const prefix = `${firstLetter}${secondLetter}${firstDigit}${secondDigit}`.toUpperCase()
    const match = findIban({ text, start: index + original.length, prefix })
    if (match !== null) {
      masked += text.slice(cursor, index) + `[IBAN …${match.lastFour}]`
      cursor = match.end
    }
  }

  return masked + text.slice(cursor)
}

/**
 * Masks every retained bank text field on an operation.
 * @param operation The operation before assigning a booked or pending status.
 * @returns The operation data with only masked bank text.
 */
export function maskOperationText(operation: Omit<BankOperation, 'status'>): Omit<BankOperation, 'status'> {
  const { label, counterparty, bankCode, entryReference } = operation
  return {
    ...operation,
    label: label === null ? null : maskIbans(label),
    counterparty: counterparty === null ? null : maskIbans(counterparty),
    bankCode: bankCode === null ? null : maskIbans(bankCode),
    entryReference: entryReference === null ? null : maskIbans(entryReference),
  }
}
