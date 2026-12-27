import { describe, expect, it } from 'vitest'
import { maskIbans } from '@/features/bank-sync/domain/mask-ibans'
import { parseAmountCents } from '@/features/bank-sync/domain/parse-amount-cents'
import { deduplicateBooked } from '@/features/bank-sync/domain/deduplicate-booked.server'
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

  it('keeps reference collisions and rank multiplicity stable across fetch order and partial windows', () => {
    const operation = {
      status: 'booked', source: 'bank', amountCents: 1230, currency: 'EUR', direction: 'debit',
      bookingDate: null, transactionDate: null, valueDate: null, effectiveDate: new Date('2026-04-03'),
      label: 'Coffee shop', counterparty: null, bankCode: null, entryReference: 'ref-a',
    } satisfies BankOperation
    const differentAmount = { ...operation, amountCents: 1500 }
    const withoutReference = { ...operation, entryReference: null, label: '  COFFEE   SHOP  ' }
    const normalized = { ...withoutReference, label: 'coffee shop' }
    expect(deduplicateBooked([withoutReference, withoutReference]).operations).toHaveLength(2)
    const input = [operation, differentAmount, operation, withoutReference, normalized]
    const full = deduplicateBooked(input)
    const keys = new Set(full.operations.map(({ dedupKey }) => dedupKey))
    expect(keys.size).toBe(4)
    expect(full.repeatedInFetch).toBe(1)
    expect(new Set(deduplicateBooked(input.toReversed()).operations.map(({ dedupKey }) => dedupKey))).toEqual(keys)
    const partial = deduplicateBooked([differentAmount, normalized])
    expect(partial.operations.map(({ dedupKey }) => keys.has(dedupKey))).toEqual([true, true])
  })
})
