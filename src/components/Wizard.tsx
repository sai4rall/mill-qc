// Pieces of the step-by-step entry flow shared by Rice (Figma 3.x) and Paraboil (Figma 2.x):
// the three-step header, the draft pill, a reading box with its limit, the above-limit dialog,
// the "before you submit" checks and the submit card.
import type { TFunction } from 'i18next'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { SaveState } from '../lib/autosave'
import { formatDateTime } from '../lib/dates'
import { breach, describeRange, fmt, parseValue, type Range } from '../lib/quality'
import { allowReading } from '../lib/validation'
import type { Audit, ReportStatus } from '../lib/types'
import { Icon } from './icons'
import { ConfirmDialog, Modal, Spinner } from './ui'

export type Step = 1 | 2 | 3

export interface StepInfo {
  title: string
  detail: ReactNode
  /** Shown under a finished step, e.g. "Change". */
  action?: ReactNode
}

/**
 * 1 · Choose the day — 2 · Enter readings — 3 · Review and submit.
 * {@code complete}: the report is submitted, so every step shows as done (ticked) and none as still open.
 */
export function Steps({ steps, current, onGo, complete }: { steps: [StepInfo, StepInfo, StepInfo]; current: Step; onGo?: (step: Step) => void; complete?: boolean }) {
  const { t } = useTranslation()
  return (
    <ol className="pf-steps pf-rise-2" aria-label={t('wizard.steps')}>
      {steps.map((s, i) => {
        const n = (i + 1) as Step
        const state = complete || n < current ? 'done' : n === current ? 'current' : 'todo'
        // A submitted report: only step 1 (another day) can be opened; its readings cannot be changed.
        const clickable = !!onGo && n !== current && n < current && (!complete || n === 1)
        return (
          <li key={n} className="pf-steps__item" data-state={state} aria-current={state === 'current' ? 'step' : undefined}>
            <span className="pf-steps__num" aria-hidden>
              {state === 'done' ? <Icon.check /> : n}
            </span>
            <span className="min-w-0">
              {clickable ? (
                <button type="button" className="pf-steps__title pf-steps__title--link" onClick={() => onGo(n)}>
                  {n} · {s.title}
                </button>
              ) : (
                <span className="pf-steps__title">
                  {n} · {s.title}
                </span>
              )}
              <span className="pf-steps__detail">{s.detail}</span>
              {s.action}
            </span>
          </li>
        )
      })}
    </ol>
  )
}

/** "Draft · saving as you type", "Draft · not submitted" or "Submitted · locked". */
export function DraftPill({ status, save, extra }: { status: ReportStatus | null; save: SaveState; extra?: string }) {
  const { t } = useTranslation()
  if (status === 'SUBMITTED')
    return (
      <span className="pf-draft-pill" data-tone="ok">
        <Icon.lock aria-hidden /> {t('wizard.submittedLocked')}
      </span>
    )
  const text =
    save.phase === 'saving' || save.phase === 'dirty'
      ? t('wizard.draftSaving')
      : save.phase === 'error' || save.phase === 'blocked'
        ? t('wizard.draftNotSaved')
        : extra ?? (status === 'DRAFT' ? t('wizard.draftNotSubmitted') : t('wizard.draftNew'))
  return (
    <span className="pf-draft-pill" data-tone={save.phase === 'error' || save.phase === 'blocked' ? 'danger' : undefined} role="status">
      <span className="pf-chip__dot" aria-hidden /> {t('status.DRAFT')} · {text}
    </span>
  )
}

/** Limit text under a reading box: "Limit 12.00 – 14.50", "Limit: at most 6.50", "No limit set". */
export function limitHint(t: TFunction, range: Range | null, lineCode?: string, lineOwn?: boolean): string {
  if (!range || (range.min === null && range.max === null)) return t('wizard.noLimit')
  const on = lineOwn && lineCode ? ` ${t('wizard.onLine', { line: lineCode })}` : ''
  if (range.min !== null && range.max !== null) return `${t('wizard.limit')} ${describeRange(range)}${on}`
  if (range.max !== null) return `${t('wizard.atMost', { value: fmt(range.max) })}${on}`
  return `${t('wizard.atLeast', { value: fmt(range.min) })}${on}`
}

export function ReadingField(props: {
  id: string
  label: string
  value: string
  onChange: (v: string) => void
  unit?: string
  range: Range | null
  hint?: string
  readOnly?: boolean
  placeholder?: string
  digits?: number
}) {
  const { t } = useTranslation()
  const parsed = parseValue(props.value)
  const b = parsed.invalid ? null : breach(props.range, parsed.value)
  // A keystroke that is not part of a number (letter, sign, symbol, third decimal) is refused and explained briefly.
  const [refused, setRefused] = useState(false)
  useEffect(() => {
    if (!refused) return
    const id = window.setTimeout(() => setRefused(false), 2500)
    return () => window.clearTimeout(id)
  }, [refused])
  const state = parsed.invalid || refused ? 'invalid' : b ? 'flag' : undefined
  const msgId = `${props.id}-msg`
  return (
    <div className="pf-reading-box" data-state={state}>
      <label className="pf-reading-box__label" htmlFor={props.id}>
        {props.label}
      </label>
      <div className="pf-reading-box__control">
        <input
          id={props.id}
          className="pf-reading-box__input"
          inputMode="decimal"
          autoComplete="off"
          placeholder={props.placeholder ?? (props.digits === 1 ? '0.0' : '0.00')}
          value={props.value}
          readOnly={props.readOnly}
          aria-invalid={state ? true : undefined}
          aria-describedby={msgId}
          onChange={(e) => {
            const v = e.target.value.trim()
            if (allowReading(v, props.digits ?? 2)) {
              setRefused(false)
              props.onChange(v)
            } else setRefused(true)
          }}
        />
        {b && <Icon.error aria-hidden className="pf-reading-box__alert" />}
        {props.unit && <span className="pf-reading-box__unit">{props.unit}</span>}
      </div>
      <span id={msgId} className="pf-reading-box__hint">
        {parsed.invalid || refused ? (
          t('validation.readingTyping', { max: props.digits === 1 ? '999.9' : '999.99' })
        ) : b ? (
          <>
            {b === 'high' ? <Icon.up aria-hidden /> : <Icon.down aria-hidden />}
            {b === 'high' ? t('wizard.aboveMax', { value: fmt(props.range?.max) }) : t('wizard.belowMin', { value: fmt(props.range?.min) })}
          </>
        ) : (
          props.hint
        )}
      </span>
    </div>
  )
}

export interface Breach {
  key: string
  label: string
  value: number
  range: Range
  side: 'high' | 'low'
}

/** The red "X is above the limit" bar shown under the form while a value is out of limit. */
export function BreachBar({ items }: { items: Breach[] }) {
  const { t } = useTranslation()
  if (items.length === 0) return null
  return (
    <div className="pf-breach-bar" role="alert">
      <Icon.warn aria-hidden />
      <div>
        {items.map((b) => (
          <p key={b.key}>
            <strong>{t(b.side === 'high' ? 'wizard.isAbove' : 'wizard.isBelow', { name: b.label, value: fmt(b.value), range: describeRange(b.range) })}</strong>{' '}
            {t('wizard.checkSample')}
          </p>
        ))}
      </div>
    </div>
  )
}

/** Asked once on save when a value is out of limit: change it, or keep it (it shows dark red on the report). */
export function LimitDialog(props: { open: boolean; breach: Breach | null; context: string; scope: string; unit?: string; digits?: number; onChange: () => void; onConfirm: () => void }) {
  const { t } = useTranslation()
  const b = props.breach
  if (!b) return null
  const delta = b.side === 'high' ? b.value - (b.range.max ?? 0) : (b.range.min ?? 0) - b.value
  const should =
    b.range.min !== null && b.range.max !== null
      ? `${fmt(b.range.min)} – ${fmt(b.range.max)}`
      : b.range.max !== null
        ? t('wizard.atMostShort', { value: fmt(b.range.max) })
        : t('wizard.atLeastShort', { value: fmt(b.range.min) })
  const unit = props.unit ?? '%'
  return (
    <Modal
      open={props.open}
      onOpenChange={(o) => !o && props.onChange()}
      title={t(b.side === 'high' ? 'wizard.dialogAbove' : 'wizard.dialogBelow', { name: b.label })}
      description={props.context}
      icon={Icon.warn}
      tone="danger"
      footer={
        <>
          <button type="button" className="pf-btn pf-btn--lg" onClick={props.onChange}>
            {t('wizard.changeValue')}
          </button>
          <button type="button" className="pf-btn pf-btn--danger pf-btn--lg" onClick={props.onConfirm} autoFocus>
            {t('wizard.saveWith', { value: fmt(b.value, props.digits ?? 2) })}
          </button>
        </>
      }
    >
      <div className="pf-limit-compare">
        <div className="pf-limit-compare__box">
          <span>{t('wizard.shouldBe')}</span>
          <strong>
            {should} {unit}
          </strong>
          <small>{props.scope}</small>
        </div>
        <div className="pf-limit-compare__box" data-tone="danger">
          <span>{t('wizard.youEntered')}</span>
          <strong>
            {fmt(b.value, props.digits ?? 2)} {unit}
          </strong>
          <small>{t('wizard.thisReading')}</small>
        </div>
      </div>
      <div className="pf-limit-delta">
        {b.side === 'high' ? <Icon.up aria-hidden /> : <Icon.down aria-hidden />}
        {t(b.side === 'high' ? 'wizard.deltaAbove' : 'wizard.deltaBelow', { value: fmt(delta) })}
      </div>
      <p className="mt-4 text-[length:var(--pf-text-sm)]">{t('wizard.dialogBody', { value: fmt(b.value) })}</p>
    </Modal>
  )
}

export function CheckItem({ tone, title, detail, action }: { tone: 'ok' | 'flag' | 'info' | 'todo'; title: ReactNode; detail?: ReactNode; action?: ReactNode }) {
  const CheckIcon = tone === 'ok' ? Icon.check : tone === 'flag' ? Icon.flag : tone === 'info' ? Icon.info : Icon.clock
  return (
    <li className="pf-check-item" data-tone={tone}>
      <span className="pf-check-item__icon" aria-hidden>
        <CheckIcon />
      </span>
      <div className="min-w-0 flex-1">
        <div className="pf-check-item__title">{title}</div>
        {detail && <div className="pf-check-item__detail">{detail}</div>}
      </div>
      {action}
    </li>
  )
}

/** "Ready to submit": Submit / Back to entry; once submitted, the lock, the downloads and (admin) Reopen. */
export function SubmitCard(props: {
  status: ReportStatus | null
  audit: Audit | null
  lang: string
  canEdit: boolean
  isAdmin: boolean
  body: string
  outOfLimit: number
  onSubmit: () => Promise<void>
  onReopen: () => Promise<void>
  onBack: () => void
  onView: () => void
  onExcel: () => Promise<void>
  onPdf: () => Promise<void>
  flush: () => Promise<boolean>
}) {
  const { t } = useTranslation()
  const [dialog, setDialog] = useState<'submit' | 'reopen' | null>(null)
  const [busy, setBusy] = useState(false)
  const submitted = props.status === 'SUBMITTED'

  async function run(fn: () => Promise<void>) {
    setBusy(true)
    try {
      await fn()
      setDialog(null)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="pf-card pf-card--pad pf-submit-card" aria-labelledby="submit-title">
      <h2 id="submit-title" className="pf-card__title">
        {submitted ? t('wizard.submittedTitle') : t('wizard.readyTitle')}
      </h2>
      <p className="pf-muted text-[length:var(--pf-text-sm)]">
        {submitted
          ? props.audit?.submittedBy
            ? t('entry.lockedBody', { name: props.audit.submittedBy, time: formatDateTime(props.audit.submittedAt, props.lang) })
            : t('entry.lockedBodyNoName')
          : props.body}
      </p>
      {!submitted && props.canEdit && (
        <button type="button" className="pf-btn pf-btn--primary pf-btn--xl pf-btn--block" disabled={props.status === null} onClick={async () => (await props.flush()) && setDialog('submit')}>
          <Icon.submit aria-hidden />
          {t('entry.submit')}
        </button>
      )}
      {submitted && (
        <div className="grid grid-cols-3 gap-2">
          <button type="button" className="pf-btn" onClick={props.onView}>
            <Icon.show aria-hidden />
            {t('common.view')}
          </button>
          <button type="button" className="pf-btn" onClick={() => void props.onExcel()}>
            <Icon.download aria-hidden />
            {t('reports.excel')}
          </button>
          <button type="button" className="pf-btn" onClick={() => void props.onPdf()}>
            <Icon.download aria-hidden />
            {t('reports.pdf')}
          </button>
        </div>
      )}
      {submitted && props.isAdmin && (
        <button type="button" className="pf-btn pf-btn--block" onClick={() => setDialog('reopen')}>
          <Icon.reopen aria-hidden />
          {t('entry.reopen')}
        </button>
      )}
      {!submitted && (
        <button type="button" className="pf-btn pf-btn--lg pf-btn--block" onClick={props.onBack}>
          <Icon.back aria-hidden />
          {t('wizard.backToEntry')}
        </button>
      )}
      <ConfirmDialog
        open={dialog === 'submit'}
        onOpenChange={(o) => !o && setDialog(null)}
        title={t('entry.submitTitle')}
        body={props.outOfLimit > 0 ? t('wizard.submitWithFlags', { count: props.outOfLimit }) : t('entry.submitBody')}
        confirmLabel={t('entry.submit')}
        icon={Icon.submit}
        busy={busy}
        onConfirm={() => void run(props.onSubmit)}
      />
      <ConfirmDialog
        open={dialog === 'reopen'}
        onOpenChange={(o) => !o && setDialog(null)}
        title={t('entry.reopenTitle')}
        body={t('entry.reopenBody')}
        confirmLabel={t('entry.reopen')}
        icon={Icon.reopen}
        busy={busy}
        onConfirm={() => void run(props.onReopen)}
      />
      {busy && <Spinner label={t('entry.saving')} />}
    </section>
  )
}
