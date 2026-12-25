import type { Lang } from './types'

const LOCALE: Record<Lang, string> = { en: 'en-IN', te: 'te-IN', hi: 'hi-IN' }

export function locale(lang: string): string {
  return LOCALE[(lang as Lang) in LOCALE ? (lang as Lang) : 'en']
}

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

/** Today's date on this computer (not UTC), as yyyy-MM-dd. */
export function todayISO(now = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function addDays(iso: string, days: number): string {
  const d = parseISODate(iso)
  d.setDate(d.getDate() + days)
  return todayISO(d)
}

export function isISODate(s: string | null | undefined): s is string {
  return !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(parseISODate(s).getTime())
}

/** "Wed, 11 Nov 2026" (or the Telugu / Hindi equivalent). */
export function formatDate(iso: string | null | undefined, lang: string, style: 'long' | 'medium' | 'short' | 'day' = 'medium'): string {
  if (!iso) return ''
  const d = parseISODate(iso.slice(0, 10))
  const options: Intl.DateTimeFormatOptions =
    style === 'long'
      ? { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }
      : style === 'short'
        ? { day: 'numeric', month: 'short' }
        : style === 'day'
          ? { weekday: 'short', day: 'numeric', month: 'short' }
          : { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }
  return new Intl.DateTimeFormat(locale(lang), options).format(d)
}

/**
 * A stored time (24-hour "HH:mm", e.g. "15:00") as people read it: "3:00 PM". 00:00 is "12:00 AM", 12:00 is "12:00 PM".
 * Times are kept and sent as 24-hour; only what is shown is 12-hour. Anything that is no time is shown as it is.
 */
export function formatTime(hhmm: string | null | undefined): string {
  const n = normalizeTime(hhmm)
  if (!n) return hhmm ?? ''
  const [h, m] = n.split(':').map(Number)
  return `${h % 12 === 0 ? 12 : h % 12}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`
}

/** "13 Dec, 6:19 PM". */
export function formatDateTime(isoDateTime: string | null | undefined, lang: string): string {
  if (!isoDateTime) return ''
  const d = new Date(isoDateTime)
  if (Number.isNaN(d.getTime())) return ''
  const day = new Intl.DateTimeFormat(locale(lang), { day: 'numeric', month: 'short' }).format(d)
  return `${day}, ${formatTime(`${pad(d.getHours())}:${pad(d.getMinutes())}`)}`
}

/** A clock with seconds: "6:19:05 PM". */
export function formatClock(d: Date, _lang?: string): string {
  const h = d.getHours()
  return `${h % 12 === 0 ? 12 : h % 12}:${pad(d.getMinutes())}:${pad(d.getSeconds())} ${h < 12 ? 'AM' : 'PM'}`
}

/**
 * Reads a time typed in 12-hour form with its AM/PM choice ("9:30" + PM → "21:30"). Hours 13–23 and 0 are taken as
 * 24-hour (so "15:00" is 3 PM whatever the switch says). Null when it is no time of day.
 */
export function from12h(typed: string, period: 'AM' | 'PM'): string | null {
  const n = normalizeTime(typed)
  if (!n) return null
  const [h, m] = n.split(':').map(Number)
  if (h === 0 || h > 12) return n
  const h24 = period === 'AM' ? (h === 12 ? 0 : h) : h === 12 ? 12 : h + 12
  return `${pad(h24)}:${pad(m)}`
}

/** A stored 24-hour time split for a 12-hour box: "21:30" → { text: "9:30", period: "PM" }. */
export function to12h(hhmm: string | null | undefined): { text: string; period: 'AM' | 'PM' } | null {
  const n = normalizeTime(hhmm)
  if (!n) return null
  const [h, m] = n.split(':').map(Number)
  return { text: `${h % 12 === 0 ? 12 : h % 12}:${pad(m)}`, period: h < 12 ? 'AM' : 'PM' }
}

/** "5 minutes ago", "yesterday" … */
export function relativeTime(isoDateTime: string | null | undefined, lang: string, now = Date.now()): string {
  if (!isoDateTime) return ''
  const diff = (new Date(isoDateTime).getTime() - now) / 1000
  const rtf = new Intl.RelativeTimeFormat(locale(lang), { numeric: 'auto' })
  const abs = Math.abs(diff)
  if (abs < 45) return rtf.format(Math.round(diff), 'second')
  if (abs < 2700) return rtf.format(Math.round(diff / 60), 'minute')
  if (abs < 79200) return rtf.format(Math.round(diff / 3600), 'hour')
  if (abs < 2592000) return rtf.format(Math.round(diff / 86400), 'day')
  return formatDateTime(isoDateTime, lang)
}

/**
 * Tidies a typed time: "930" → "09:30", "9.30" → "09:30", "21" → "21:00", "7:5" → "07:05".
 * Returns null when it cannot be read as a time of day.
 */
export function normalizeTime(raw: string | null | undefined): string | null {
  const s = (raw ?? '').trim().replace(/[.\s]/g, ':')
  if (!s) return null
  let h: number
  let m: number
  const parts = /^(\d{1,2}):(\d{1,2})$/.exec(s)
  if (parts) {
    h = Number(parts[1])
    m = Number(parts[2])
  } else if (/^\d{1,4}$/.test(s)) {
    if (s.length <= 2) {
      h = Number(s)
      m = 0
    } else {
      h = Number(s.slice(0, s.length - 2))
      m = Number(s.slice(-2))
    }
  } else {
    return null
  }
  if (h > 23 || m > 59) return null
  return `${pad(h)}:${pad(m)}`
}

/** Readings of a night shift run past midnight: 21:00, 00:00, 03:00 … sort in that order. */
export function shiftOrder(time: string, night: boolean): number {
  const [h, m] = time.split(':').map(Number)
  const minutes = (Number.isNaN(h) ? 99 : h) * 60 + (Number.isNaN(m) ? 0 : m)
  return night && minutes < 12 * 60 ? minutes + 24 * 60 : minutes
}
