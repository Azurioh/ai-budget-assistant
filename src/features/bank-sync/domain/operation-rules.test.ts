import { describe, expect, it } from 'vitest'
import { maskIbans } from '@/features/bank-sync/domain/mask-ibans'
import { parseAmountCents } from '@/features/bank-sync/domain/parse-amount-cents'
import { deduplicateBooked, prepareBookedOperation } from '@/features/bank-sync/domain/deduplicate-booked.server'
import type { BankOperation } from '@/features/bank-sync/domain/bank-operation'

describe('bank operation rules', () => {
  it.each([
    ['12.3', 1230], ['12.30', 1230], ['0.01', 1], ['-12.30', 1230],
    ['90071992547409.91', Number.MAX_SAFE_INTEGER], ['90071992547409.92', null],
    ['12.345', null], ['abc', null], ['12.3000', 1230],
  ])('parses %s as %s hundredths', (amount, expected) => {
    expect(parseAmountCents(amount)).toBe(expected)
  })

  it('rejects a nonzero digit deep in a long fractional part', () => {
    expect(parseAmountCents(`12.3${'0'.repeat(100_000)}1`)).toBeNull()
  })

  it('masks invented checksum-valid IBANs amid surrounding text', () => {
    const groups = ['FR29', '0000', '0000', '0000', '0000', '0001', '234']
    const unspaced = groups.join('')
    const spaced = groups.join(' ')
    const nonbreakingSpaced = groups.join('\u00a0')
    const longNumber = '123456789012345678901234567'
    expect(maskIbans(`Ref ${unspaced}; ${spaced} OTHER WORD ${longNumber}`))
      .toBe(`Ref [IBAN …1234]; [IBAN …1234] OTHER WORD ${longNumber}`)
    expect(maskIbans(unspaced.replace('29', '99'))).toBe(unspaced.replace('29', '99'))
    expect(maskIbans(nonbreakingSpaced)).toBe('[IBAN …1234]')
  })

  it('masks IBANs joined to other text without masking ordinary references and card labels', () => {
    const iban = ['FR29', '0000', '0000', '0000', '0000', '0001', '234'].join('')
    expect(maskIbans(`SEPA${iban}`)).toBe('SEPA[IBAN …1234]')
    expect(maskIbans(`${iban}REF`)).toBe('[IBAN …1234]REF')
    expect(maskIbans(`SEPA${iban}REF`)).toBe('SEPA[IBAN …1234]REF')
    const ordinaryText = `REF-${iban.replace('29', '99')} CARD CB1234`
    expect(maskIbans(ordinaryText)).toBe(ordinaryText)
  })

  it.each([' ', '\t', '\n', '\u00a0', '\u202f', '\u0085'])('masks split prefixes and wrapped IBANs (%j)', (space) => {
    const iban = ['F', 'R', '2', '9', '0000', '0000', '0000', '0000', '0001', '234'].join(space)
    expect(maskIbans(`🧾SEPA${iban}REF / ${iban}!`)).toBe('🧾SEPA[IBAN …1234]REF / [IBAN …1234]!')
  })

  it.each(['', ' ', '\t', '\n', '\u00a0'])('keeps ordinary labels beside national-format IBANs (%j)', (space) => {
    const norwegian = ['N', 'O', '6', '3', '0000', '0001', '234'].join(space)
    const british = ['G', 'B', '5', '5', 'TEST', '000000', '00001234'].join(space)
    const left = 'CB1234 COFFEE CARD ORDERNO80INVOICE1234END'
    const right = 'ORDERNO80RECEIPT1234END TRANSFER REMITTANCE-987'
    expect(maskIbans(`${left}${norwegian}${british}${right}`)).toBe(`${left}[IBAN …1234][IBAN …1234]${right}`)
  })

  const operation = {
    status: 'booked', source: 'bank', amountCents: 1230, currency: 'EUR', direction: 'debit',
    bookingDate: null, transactionDate: null, valueDate: null, effectiveDate: new Date('2026-04-03'),
    label: 'Coffee shop', counterparty: 'Coffee Counter', bankCode: null, entryReference: 'ref-a',
  } satisfies BankOperation

  it('assigns each reference-free occurrence a distinct 64-character digest', () => {
    const withoutReference = { ...operation, entryReference: null }
    const prepared = prepareBookedOperation(withoutReference)
    const keys = deduplicateBooked([prepared, prepared]).operations.map(({ dedupKey }) => dedupKey)
    expect(keys).toEqual([expect.stringMatching(/^[a-f0-9]{64}$/), expect.stringMatching(/^[a-f0-9]{64}$/)])
    expect(new Set(keys).size).toBe(2)
  })

  it('keeps reused references and identical purchases stable across reordered and overlapping fetches', () => {
    const differentAmount = { ...operation, amountCents: 1500 }
    const differentLabel = { ...operation, label: 'Pastry' }
    const differentCounterparty = { ...operation, counterparty: 'Another merchant' }
    const normalized = { ...operation, entryReference: ' REF-A ', label: '  COFFEE   SHOP  ', counterparty: ' coffee counter ' }
    const input = [operation, differentAmount, differentLabel, differentCounterparty, normalized].map(prepareBookedOperation)
    const full = deduplicateBooked(input)
    const keys = new Set(full.operations.map(({ dedupKey }) => dedupKey))
    expect(keys.size).toBe(5)
    expect(full.repeatedInFetch).toBe(1)
    expect(new Set(deduplicateBooked(input.toReversed()).operations.map(({ dedupKey }) => dedupKey))).toEqual(keys)
    const partial = deduplicateBooked([differentLabel, normalized, differentCounterparty, operation].map(prepareBookedOperation))
    expect(partial.operations.map(({ dedupKey }) => keys.has(dedupKey))).toEqual([true, true, true, true])
  })
})
