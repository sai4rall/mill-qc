// The arithmetic of the sheets, mirrored from the backend (domain/QualityMath, domain/LimitBook) so the screen
// shows exactly what the server stores, exports and counts.

import type { Limit, ReportType } from './types'

export interface ParsedValue {
  value: number | null
  invalid: boolean
}

const NUMBER = /^(\d{1,3})(?:[.,](\d{0,2}))?$|^[.,](\d{1,2})$/

/** Reads what was typed in a cell. Blank, "-" and "—" mean no reading (the paper sheet uses a dash). */
export function parseValue(raw: string | null | undefined): ParsedValue {
  const s = (raw ?? '').trim()
  if (s === '' || s === '-' || s === '—' || s === '–') return { value: null, invalid: false }
  if (!NUMBER.test(s)) return { value: null, invalid: true }
  return { value: Number(s.replace(',', '.')), invalid: false }
}

/** Mean of the entered values (blanks do not count), rounded half-up to 2 decimals; null when none. */
export function average(values: ReadonlyArray<number | null | undefined>): number | null {
  let cents = 0
  let n = 0
  for (const v of values) {
    if (v === null || v === undefined || Number.isNaN(v)) continue
    cents += Math.round(v * 100)
    n++
  }
  if (n === 0) return null
  // Integer arithmetic: floor((2·sum + n) / 2n) is sum/n rounded half-up (values are never negative).
  return Math.floor((2 * cents + n) / (2 * n)) / 100
}

export interface Range {
  min: number | null
  max: number | null
}

export type Breach = 'low' | 'high' | null

/** A value exactly on a limit is acceptable. */
export function breach(range: Range | null | undefined, value: number | null | undefined): Breach {
  if (!range || value === null || value === undefined) return null
  if (range.min !== null && value < range.min) return 'low'
  if (range.max !== null && value > range.max) return 'high'
  return null
}

/** Look-up of the limit that applies to a line and parameter: a line's own limit wins over the all-lines one. */
export function limitBook(limits: ReadonlyArray<Limit>, type: ReportType) {
  const own = new Map<string, Range>()
  const general = new Map<string, Range>()
  for (const l of limits) {
    if (l.reportType !== type) continue
    const range = { min: l.minValue, max: l.maxValue }
    if (l.lineId === null) general.set(l.parameter, range)
    else own.set(`${l.lineId}|${l.parameter}`, range)
  }
  return (lineId: number, parameter: string): Range | null => own.get(`${lineId}|${parameter}`) ?? general.get(parameter) ?? null
}

export type LimitLookup = ReturnType<typeof limitBook>

export function fmt(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || Number.isNaN(value)) return ''
  return value.toFixed(digits)
}

/** "12.00 – 14.50", "≤ 8.00" or "≥ 12.00". */
export function describeRange(range: Range | null | undefined): string {
  if (!range) return ''
  if (range.min !== null && range.max !== null) return `${fmt(range.min)} – ${fmt(range.max)}`
  if (range.max !== null) return `≤ ${fmt(range.max)}`
  if (range.min !== null) return `≥ ${fmt(range.min)}`
  return ''
}

/** Splits text pasted from Excel / Google Sheets into rows and cells. */
export function parseClipboardGrid(text: string): string[][] {
  const rows = text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n')
  return rows.map((r) => r.split('\t'))
}
