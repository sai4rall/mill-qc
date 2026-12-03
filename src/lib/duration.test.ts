import { describe, expect, it } from 'vitest'
import type { TFunction } from 'i18next'
import { formatMinutes, rangeDays } from './duration'

const t = ((key: string, o: Record<string, number>) => `${key}:${Object.values(o).join(',')}`) as unknown as TFunction

describe('formatMinutes', () => {
  it('reads like a person would say it', () => {
    expect(formatMinutes(null, t)).toBe('—')
    expect(formatMinutes(0, t)).toBe('duration.min:0')
    expect(formatMinutes(45, t)).toBe('duration.min:45')
    expect(formatMinutes(60, t)).toBe('duration.h:1')
    expect(formatMinutes(85, t)).toBe('duration.hMin:1,25')
    expect(formatMinutes(24 * 60, t)).toBe('duration.d:1')
    expect(formatMinutes(2 * 24 * 60 + 180, t)).toBe('duration.dH:2,3')
  })
})

describe('rangeDays', () => {
  const today = '2026-11-30'
  it('turns the presets into first and last day', () => {
    expect(rangeDays('today', today)).toEqual({ from: today, to: today })
    expect(rangeDays('yesterday', today)).toEqual({ from: '2026-11-29', to: '2026-11-29' })
    expect(rangeDays('7', today)).toEqual({ from: '2026-11-24', to: today })
    expect(rangeDays('30', today)).toEqual({ from: '2026-11-01', to: today })
  })
  it('custom: the chosen days, in order, with sensible defaults', () => {
    expect(rangeDays('custom', today, '2026-11-10', '2026-11-05')).toEqual({ from: '2026-11-05', to: '2026-11-10' })
    expect(rangeDays('custom', today, 'garbage', null)).toEqual({ from: '2026-11-24', to: today })
  })
})
