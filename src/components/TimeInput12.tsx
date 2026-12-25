// A time box in 12-hour form: "9:30" plus an AM / PM switch. The value going in and out is the stored 24-hour time
// ("21:30"), so nothing else changes. Hours 13–23 (and 0) are understood as 24-hour and move the switch to match.
// While what is typed is not (yet) a time of day, the typed text itself is passed on, so the page can say it is wrong.
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { from12h, normalizeTime, to12h } from '../lib/dates'
import { allowTime } from '../lib/validation'

type Period = 'AM' | 'PM'

export function TimeInput12(props: {
  id?: string
  value: string
  onChange: (stored: string) => void
  /** A keystroke the box does not take (a letter, a fifth digit). */
  onRefused?: () => void
  onFocus?: () => void
  onBlur?: () => void
  readOnly?: boolean
  invalid?: boolean
  describedBy?: string
  ariaLabel?: string
  autoFocus?: boolean
  inputClassName: string
  size?: 'md' | 'lg'
}) {
  const { t } = useTranslation()
  const start = to12h(props.value)
  const [text, setText] = useState(start?.text ?? props.value)
  const [period, setPeriod] = useState<Period>(start?.period ?? (new Date().getHours() < 12 ? 'AM' : 'PM'))
  const sent = useRef(props.value)

  // A value set from outside (the "Now" link, another batch): show it.
  useEffect(() => {
    if (props.value === sent.current) return
    sent.current = props.value
    const s = to12h(props.value)
    if (s) {
      setText(s.text)
      setPeriod(s.period)
    } else setText(props.value)
  }, [props.value])

  const emit = (nextText: string, nextPeriod: Period) => {
    let stored = nextText.trim()
    if (stored) {
      const v = from12h(stored, nextPeriod)
      if (v) {
        // Typed as 24-hour (0 or 13–23): the switch follows.
        const typedHour = Number(normalizeTime(stored)!.slice(0, 2))
        if (typedHour === 0 || typedHour > 12) setPeriod(typedHour < 12 ? 'AM' : 'PM')
        stored = v
      }
    }
    sent.current = stored
    props.onChange(stored)
  }

  return (
    <div className="pf-time12" data-size={props.size ?? 'lg'}>
      <input
        id={props.id}
        className={props.inputClassName}
        autoComplete="off"
        inputMode="numeric"
        placeholder="hh:mm"
        maxLength={5}
        value={text}
        readOnly={props.readOnly}
        autoFocus={props.autoFocus}
        aria-label={props.ariaLabel}
        aria-invalid={props.invalid || undefined}
        aria-describedby={props.describedBy}
        onChange={(e) => {
          const raw = e.target.value.trim()
          // Typing "a" or "p" sets AM or PM instead of going into the box.
          const last = raw.slice(-1).toLowerCase()
          if (last === 'a' || last === 'p') {
            const p: Period = last === 'a' ? 'AM' : 'PM'
            setPeriod(p)
            emit(text, p)
            return
          }
          if (!allowTime(raw)) return props.onRefused?.()
          setText(raw)
          emit(raw, period)
        }}
        onFocus={props.onFocus}
        onBlur={() => {
          const s = to12h(from12h(text, period))
          if (s) setText(s.text) // "930" → "9:30"
          props.onBlur?.()
        }}
      />
      {/* One switch showing AM or PM; pressing it changes to the other. */}
      <button
        type="button"
        className="pf-time12__toggle"
        disabled={props.readOnly}
        aria-label={t('time.switch', { now: t(period === 'AM' ? 'time.am' : 'time.pm'), other: t(period === 'AM' ? 'time.pm' : 'time.am') })}
        title={t('time.switch', { now: t(period === 'AM' ? 'time.am' : 'time.pm'), other: t(period === 'AM' ? 'time.pm' : 'time.am') })}
        onClick={() => {
          const p: Period = period === 'AM' ? 'PM' : 'AM'
          setPeriod(p)
          emit(text, p)
        }}
      >
        {t(period === 'AM' ? 'time.am' : 'time.pm')}
        <svg viewBox="0 0 12 12" aria-hidden width="10" height="10"><path d="M3 4.5 6 1.5l3 3M3 7.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
    </div>
  )
}
