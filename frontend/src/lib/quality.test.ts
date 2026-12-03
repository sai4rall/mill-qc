import { describe, expect, it } from 'vitest'
import { addDays, normalizeTime, shiftOrder, todayISO } from './dates'
import { average, breach, describeRange, limitBook, parseClipboardGrid, parseValue } from './quality'
import type { Limit } from './types'

describe('parseValue', () => {
  it('reads numbers with a dot or a comma', () => {
    expect(parseValue('13.98')).toEqual({ value: 13.98, invalid: false })
    expect(parseValue('8,6')).toEqual({ value: 8.6, invalid: false })
    expect(parseValue('.5')).toEqual({ value: 0.5, invalid: false })
  })
  it('treats blanks and the sheet dash as no reading', () => {
    for (const s of ['', '  ', '-', '—']) expect(parseValue(s)).toEqual({ value: null, invalid: false })
  })
  it('rejects text, negatives, more than 2 decimals and values above 999.99', () => {
    for (const s of ['abc', '-1', '1.234', '1000', '12a']) expect(parseValue(s).invalid).toBe(true)
  })
})

describe('average (same rule as the server)', () => {
  it('ignores blank cells', () => {
    expect(average([5, null, 5, undefined, 5])).toBe(5)
  })
  it('rounds half up to 2 decimals without floating-point drift', () => {
    expect(average([1, 1.01])).toBe(1.01) // mean 1.005: Math.round(1.005 * 100) / 100 would give 1.00
    expect(average([2.67, 2.68])).toBe(2.68) // mean 2.675, another value floating point gets wrong
    expect(average([0.01, 0.02])).toBe(0.02) // 0.015 → 0.02
    expect(average([13.97, 13.98, 13.99, 13.98])).toBe(13.98)
  })
  it('is null when nothing was entered', () => {
    expect(average([null, undefined])).toBeNull()
  })
})

describe('limits', () => {
  const limits: Limit[] = [
    { id: 1, reportType: 'DRYER', lineId: null, parameter: 'mc', minValue: 12, maxValue: 13.5 },
    { id: 2, reportType: 'DRYER', lineId: null, parameter: 'broken', minValue: null, maxValue: 7 },
    { id: 3, reportType: 'DRYER', lineId: 5, parameter: 'broken', minValue: null, maxValue: 6.5 },
    { id: 4, reportType: 'RICE', lineId: null, parameter: 'mc', minValue: 12, maxValue: 14.5 },
  ]
  const book = limitBook(limits, 'DRYER')

  it("uses a line's own limit before the all-lines limit", () => {
    expect(book(5, 'broken')).toEqual({ min: null, max: 6.5 })
    expect(book(9, 'broken')).toEqual({ min: null, max: 7 })
  })
  it('keeps the two report types apart', () => {
    expect(book(5, 'mc')).toEqual({ min: 12, max: 13.5 })
  })
  it('accepts a value exactly on a limit', () => {
    expect(breach(book(5, 'broken'), 6.5)).toBeNull()
    expect(breach(book(5, 'broken'), 6.51)).toBe('high')
    expect(breach(book(1, 'mc'), 11.99)).toBe('low')
    expect(breach(book(1, 'mc'), null)).toBeNull()
  })
  it('describes a range for people', () => {
    expect(describeRange({ min: 12, max: 14.5 })).toBe('12.00 – 14.50')
    expect(describeRange({ min: null, max: 8 })).toBe('≤ 8.00')
    expect(describeRange({ min: 1, max: null })).toBe('≥ 1.00')
  })
})

describe('clipboard and time helpers', () => {
  it('splits a block copied from Excel', () => {
    expect(parseClipboardGrid('1\t2\r\n3\t4\r\n')).toEqual([
      ['1', '2'],
      ['3', '4'],
    ])
  })
  it('tidies typed times', () => {
    expect(normalizeTime('930')).toBe('09:30')
    expect(normalizeTime('9.30')).toBe('09:30')
    expect(normalizeTime('21')).toBe('21:00')
    expect(normalizeTime('7:5')).toBe('07:05')
    expect(normalizeTime('25:00')).toBeNull()
    expect(normalizeTime('soon')).toBeNull()
  })
  it('orders night-shift times across midnight', () => {
    const night = ['03:00', '21:00', '00:00'].sort((a, b) => shiftOrder(a, true) - shiftOrder(b, true))
    expect(night).toEqual(['21:00', '00:00', '03:00'])
  })
  it('works with local calendar dates', () => {
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01')
    expect(todayISO(new Date(2026, 10, 15, 23, 59))).toBe('2026-11-15')
  })
})
