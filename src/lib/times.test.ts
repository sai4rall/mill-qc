// Every way a time can be typed into a time box (paraboil batch time, rice "Another time").
import { describe, expect, it } from 'vitest'
import { formatDateTime, formatTime, from12h, normalizeTime, to12h } from './dates'
import { allowTime } from './validation'

describe('typed times', () => {
  it('tidies every real time of day', () => {
    const ok: [string, string][] = [
      ['00:00', '00:00'], ['0:0', '00:00'], ['23:59', '23:59'], ['9', '09:00'], ['09', '09:00'], ['930', '09:30'], ['0930', '09:30'],
      ['2359', '23:59'], ['12:5', '12:05'], ['9.30', '09:30'], ['9 30', '09:30'],
    ]
    for (const [typed, time] of ok) expect(normalizeTime(typed), typed).toBe(time)
  })
  it('refuses what is no time of day', () => {
    for (const typed of ['44:44', '24:00', '23:60', '2400', '1260', '99', '12:', '1:', ':30', '::', '12345', 'abc', '-1:00', '12:30pm'])
      expect(normalizeTime(typed), typed).toBeNull()
  })
  it('lets only digits and one colon be typed, at most 4 digits', () => {
    for (const typed of ['', '4', '44', '44:', '44:4', '44:44', '930', '0930']) expect(allowTime(typed), typed).toBe(true)
    for (const typed of ['abc', '12:30pm', '-1', '12345', '1:2:3', '9.30']) expect(allowTime(typed), typed).toBe(false)
  })
})

describe('12-hour times', () => {
  it('shows stored 24-hour times as 12-hour', () => {
    const shown: [string, string][] = [['00:00', '12:00 AM'], ['00:30', '12:30 AM'], ['09:00', '9:00 AM'], ['11:59', '11:59 AM'], ['12:00', '12:00 PM'], ['15:00', '3:00 PM'], ['21:05', '9:05 PM'], ['23:59', '11:59 PM']]
    for (const [stored, text] of shown) expect(formatTime(stored), stored).toBe(text)
    expect(formatTime('44:44')).toBe('44:44') // no time: shown as typed
    expect(formatTime(null)).toBe('')
  })
  it('reads a typed 12-hour time with its AM / PM choice', () => {
    const read: [string, 'AM' | 'PM', string][] = [
      ['9:30', 'AM', '09:30'], ['9:30', 'PM', '21:30'], ['12:00', 'AM', '00:00'], ['12:00', 'PM', '12:00'], ['12:15', 'AM', '00:15'],
      ['930', 'PM', '21:30'], ['9', 'PM', '21:00'], ['15:00', 'AM', '15:00'], ['0:30', 'PM', '00:30'], ['23:59', 'AM', '23:59'],
    ]
    for (const [typed, period, stored] of read) expect(from12h(typed, period), `${typed} ${period}`).toBe(stored)
    for (const typed of ['44:44', '24:00', '13:60', '', 'ab']) expect(from12h(typed, 'PM'), typed).toBeNull()
  })
  it('splits a stored time for the 12-hour box, and back', () => {
    expect(to12h('21:30')).toEqual({ text: '9:30', period: 'PM' })
    expect(to12h('00:05')).toEqual({ text: '12:05', period: 'AM' })
    expect(to12h('12:00')).toEqual({ text: '12:00', period: 'PM' })
    for (let h = 0; h < 24; h++) {
      const stored = `${String(h).padStart(2, '0')}:45`
      const s = to12h(stored)!
      expect(from12h(s.text, s.period), stored).toBe(stored)
    }
  })
  it('shows date and time with a 12-hour clock', () => {
    expect(formatDateTime('2026-12-13T18:19:00', 'en')).toMatch(/13 Dec, 6:19 PM$/)
  })
})
