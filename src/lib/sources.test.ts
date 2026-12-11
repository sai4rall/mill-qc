import { describe, expect, it } from 'vitest'
import { hasSourceRow, readingSource, shownSourceParams, tidySources } from './masters'
import type { Masters, Param, RiceReading } from './types'

const masters = {
  sources: [
    { id: 1, parameter: 'vta1Broken', name: 'A', sortOrder: 1, active: true },
    { id: 2, parameter: 'vta1Broken', name: 'B', sortOrder: 2, active: true },
    { id: 3, parameter: 'vta1Broken', name: 'C', sortOrder: 3, active: false },
  ],
} as unknown as Masters

describe('sample sources', () => {
  it('treats every switched-on source as mixed and keeps a narrower choice', () => {
    expect(tidySources(masters, { vta1Broken: ['A', 'B'] })).toEqual({})
    expect(tidySources(masters, { vta1Broken: ['A'] })).toEqual({ vta1Broken: ['A'] })
    expect(tidySources(masters, { vta1Broken: ['A', 'C'] })).toEqual({ vta1Broken: ['A', 'C'] })
    expect(tidySources(masters, { vta1Broken: [] })).toEqual({})
    expect(tidySources(masters, undefined)).toEqual({})
  })

  it('shows each read reading as mixed or with its sources, only for parameters that have sources', () => {
    const sourced = { key: 'vta1Broken', label: 'VTA 1st pass broken', group: null, averaged: true, sourced: true } as Param
    const noList = { key: 'silky', label: 'Silky', group: null, averaged: true, sourced: true } as Param
    const plain = { key: 'moisture', label: 'Moisture', group: null, averaged: true, sourced: false } as Param
    const shown = shownSourceParams(masters, [plain, sourced, noList])
    expect(shown).toEqual([sourced])

    const notMixed = { time: '09:00', values: { vta1Broken: 5 }, sources: { vta1Broken: ['A'] } } as RiceReading
    const mixed = { time: '12:00', values: { vta1Broken: 6 } } as RiceReading
    const empty = { time: '15:00', values: { vta1Broken: null, moisture: 14 }, sources: { vta1Broken: ['B'] } } as RiceReading
    expect(readingSource(notMixed, 'vta1Broken')).toEqual(['A'])
    expect(readingSource(mixed, 'vta1Broken')).toBe('mixed')
    expect(readingSource(empty, 'vta1Broken')).toBeNull()
    expect([notMixed, mixed, empty].map((r) => hasSourceRow(r, shown))).toEqual([true, true, false])
  })
})
