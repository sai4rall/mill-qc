import type { TFunction } from 'i18next'
import { addDays, isISODate } from './dates'

/** Report periods: today, yesterday, the last 7 or 30 days, or chosen days. */
export type Range = 'today' | 'yesterday' | '7' | '30' | 'custom'
export const RANGES: Range[] = ['today', 'yesterday', '7', '30', 'custom']

/** The first and last day of a preset range (custom: the chosen days). */
export function rangeDays(range: Range, today: string, from?: string | null, to?: string | null): { from: string; to: string } {
  switch (range) {
    case 'today':
      return { from: today, to: today }
    case 'yesterday':
      return { from: addDays(today, -1), to: addDays(today, -1) }
    case '7':
      return { from: addDays(today, -6), to: today }
    case '30':
      return { from: addDays(today, -29), to: today }
    default: {
      const f = isISODate(from) ? from : addDays(today, -6)
      const t = isISODate(to) ? to : today
      return f <= t ? { from: f, to: t } : { from: t, to: f }
    }
  }
}


/** "45 min", "1 h 25 min", "2 d 3 h" — minutes as a person reads them. */
export function formatMinutes(minutes: number | null | undefined, t: TFunction): string {
  if (minutes === null || minutes === undefined || Number.isNaN(minutes)) return '—'
  const m = Math.max(0, Math.round(minutes))
  if (m < 60) return t('duration.min', { m })
  if (m < 24 * 60) {
    const h = Math.floor(m / 60)
    const rest = m % 60
    return rest === 0 ? t('duration.h', { h }) : t('duration.hMin', { h, m: rest })
  }
  const d = Math.floor(m / (24 * 60))
  const h = Math.floor((m % (24 * 60)) / 60)
  return h === 0 ? t('duration.d', { d }) : t('duration.dH', { d, h })
}
