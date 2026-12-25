import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { TFunction } from 'i18next'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/auth'
import { Icon } from '../components/icons'
import { UserManager } from '../components/UserManager'
import { LinesTab, UnitsTab } from '../components/UnitsAndLines'
import { SourcesTab, VarietiesTab } from '../components/Varieties'
import { toast } from '../components/toast'
import { Empty, errorMessage, Field, Modal, PageHeader, Skeleton, Spinner } from '../components/ui'
import { api } from '../lib/api'
import { dryerLabel, linesOf, mastersKey, riceLabel, useMasters } from '../lib/masters'
import { describeRange, fmt, parseValue } from '../lib/quality'
import { accept, allowReading } from '../lib/validation'
import { TimeInput12 } from '../components/TimeInput12'
import { formatTime, normalizeTime } from '../lib/dates'
import type { Limit, Line, Masters, ReportType } from '../lib/types'

const TABS = ['limits', 'units', 'lists', 'sources', 'times', 'users'] as const
type Tab = (typeof TABS)[number]

export default function SettingsPage() {
  const { t } = useTranslation()
  const [search, setSearch] = useSearchParams()
  const masters = useMasters()
  const { can } = useAuth()
  const tabs = TABS.filter((id) => (id === 'users' ? can('USERS') : can('SETTINGS')))
  const tabParam = search.get('tab') as Tab | null
  const tab: Tab = tabParam && (tabs as readonly string[]).includes(tabParam) ? tabParam : tabs[0] ?? 'limits'
  const labels: Record<Tab, { label: string; icon: typeof Icon.limits }> = {
    limits: { label: t('settings.tabLimits'), icon: Icon.limits },
    units: { label: t('settings.tabUnitsLines'), icon: Icon.unit },
    lists: { label: t('catalog.tabVarieties'), icon: Icon.lists },
    sources: { label: t('catalog.tabSources'), icon: Icon.lines },
    times: { label: t('settings.tabTimes'), icon: Icon.clock },
    users: { label: t('settings.tabUsers'), icon: Icon.users },
  }

  return (
    <>
      <PageHeader eyebrow={<><Icon.settings aria-hidden width={14} height={14} /> {t('nav.admin')}</>} title={t('settings.title')} description={t('settings.subtitle')} />
      <div className="pf-tabs pf-rise-2" role="tablist" aria-label={t('settings.title')}>
        {tabs.map((id) => {
          const TabIcon = labels[id].icon
          return (
            <button
              key={id}
              type="button"
              role="tab"
              id={`tab-${id}`}
              aria-selected={tab === id}
              aria-controls={`panel-${id}`}
              className="pf-tab"
              onClick={() => setSearch({ tab: id }, { replace: true })}
            >
              <TabIcon aria-hidden /> {labels[id].label}
            </button>
          )
        })}
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="flex flex-col gap-5 pf-rise-3">
        {masters.isError ? (
          <Empty icon={Icon.error} title={t('errors.loadFailed')} text={errorMessage(masters.error, t)} />
        ) : !masters.data ? (
          <Skeleton style={{ height: '24rem', borderRadius: 'var(--pf-radius-card)' }} />
        ) : tab === 'limits' ? (
          <LimitsTab masters={masters.data} t={t} />
        ) : tab === 'units' ? (
          <div className="flex flex-col gap-8">
            <UnitsTab masters={masters.data} t={t} />
            <LinesTab masters={masters.data} t={t} />
          </div>
        ) : tab === 'lists' ? (
          <ListsTab masters={masters.data} t={t} />
        ) : tab === 'sources' ? (
          <SourcesTab masters={masters.data} t={t} />
        ) : tab === 'times' ? (
          <TimesTab masters={masters.data} t={t} />
        ) : (
          <UserManager client={api} queryKey={['admin-users']} title={t('settings.users')} subtitle={t('settings.roleHelp')} />
        )}
      </div>
    </>
  )
}

function useMastersUpdate() {
  const queryClient = useQueryClient()
  return {
    setLimits: (limits: Limit[]) => queryClient.setQueryData<Masters>(mastersKey, (m) => (m ? { ...m, limits } : m)),
    refresh: () => queryClient.invalidateQueries({ queryKey: mastersKey }),
    afterLimits: () => {
      void queryClient.invalidateQueries({ queryKey: ['reports'] })
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
    },
  }
}

const num = (s: string): number | null | 'bad' => {
  const p = parseValue(s)
  return p.invalid ? 'bad' : p.value
}

// ------------------------------------------------------------------ quality limits

function LimitsTab({ masters, t }: { masters: Masters; t: TFunction }) {
  return (
    <>
      <div className="pf-alert pf-alert--info">
        <Icon.info aria-hidden />
        <div className="pf-alert__body">{t('settings.limitsIntro')}</div>
      </div>
      <LimitTable type="RICE" title={t('settings.riceLimits')} masters={masters} t={t} />
      <LimitTable type="DRYER" title={t('settings.dryerLimits')} masters={masters} t={t} />
    </>
  )
}

function LimitTable({ type, title, masters, t }: { type: ReportType; title: string; masters: Masters; t: TFunction }) {
  const params = type === 'RICE' ? masters.riceParams : masters.dryerParams
  const lines = linesOf(masters, null, type, true)
  const [dialog, setDialog] = useState<{ parameter: string; lineId: number | null } | null>(null)
  const label = (key: string, fallback: string, group: string | null) => (type === 'RICE' ? riceLabel(t, { key, label: fallback, group }) : dryerLabel(t, key, fallback))
  return (
    <section className="pf-card">
      <header className="pf-card__header">
        <h2 className="pf-card__title flex items-center gap-2">
          {type === 'RICE' ? <Icon.rice aria-hidden width={18} height={18} /> : <Icon.paraboil aria-hidden width={18} height={18} />}
          {title}
        </h2>
      </header>
      <div className="overflow-x-auto">
        <table className="pf-table">
          <thead>
            <tr>
              <th scope="col">{t('settings.parameter')}</th>
              <th scope="col">
                {t('settings.allLines')} · {t('common.min')} – {t('common.max')}
              </th>
              <th scope="col">{t('settings.lineLimits')}</th>
            </tr>
          </thead>
          <tbody>
            {params.map((p) => {
              const general = masters.limits.find((l) => l.reportType === type && l.lineId === null && l.parameter === p.key) ?? null
              const own = masters.limits.filter((l) => l.reportType === type && l.lineId !== null && l.parameter === p.key)
              return (
                <tr key={p.key}>
                  <th scope="row" className="pf-table__rowhead">
                    {label(p.key, p.label, p.group)}
                  </th>
                  <td>
                    <GeneralLimit type={type} parameter={p.key} limit={general} t={t} />
                  </td>
                  <td>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {own.map((l) => {
                        const line = lines.find((x) => x.id === l.lineId)
                        return (
                          <button key={l.id} type="button" className="pf-chip pf-chip--primary pf-chip--lg cursor-pointer" onClick={() => setDialog({ parameter: p.key, lineId: l.lineId })}>
                            {line?.code ?? l.lineId} {describeRange({ min: l.minValue, max: l.maxValue })}
                            <Icon.edit aria-hidden />
                          </button>
                        )
                      })}
                      <button type="button" className="pf-btn pf-btn--ghost pf-btn--sm" onClick={() => setDialog({ parameter: p.key, lineId: null })}>
                        <Icon.add aria-hidden /> {t('settings.addLineLimit')}
                      </button>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {dialog && (
        <LineLimitDialog
          type={type}
          parameter={dialog.parameter}
          parameterLabel={label(dialog.parameter, dialog.parameter, null)}
          initialLine={dialog.lineId}
          lines={lines}
          limits={masters.limits}
          onClose={() => setDialog(null)}
          t={t}
        />
      )}
    </section>
  )
}

function GeneralLimit({ type, parameter, limit, t }: { type: ReportType; parameter: string; limit: Limit | null; t: TFunction }) {
  const update = useMastersUpdate()
  const saved = { min: limit?.minValue === null || limit?.minValue === undefined ? '' : fmt(limit.minValue), max: limit?.maxValue === null || limit?.maxValue === undefined ? '' : fmt(limit.maxValue) }
  const [draft, setDraft] = useState(saved)
  const [error, setError] = useState<string | null>(null)
  const dirty = draft.min !== saved.min || draft.max !== saved.max
  const save = useMutation({
    mutationFn: (body: { minValue: number | null; maxValue: number | null }) => api.put<Limit[]>('/admin/limits', { reportType: type, lineId: null, parameter, ...body }),
    onSuccess: (limits, body) => {
      update.setLimits(limits)
      update.afterLimits()
      toast.ok(body.minValue === null && body.maxValue === null ? t('settings.limitRemoved') : t('settings.limitSaved'))
    },
    onError: (err) => toast.error(errorMessage(err, t)),
  })

  function submit(e?: FormEvent) {
    e?.preventDefault()
    const min = num(draft.min)
    const max = num(draft.max)
    if (min === 'bad' || max === 'bad') return setError(t('entry.tipInvalid'))
    if (min !== null && max !== null && min > max) return setError(t('settings.minAboveMax'))
    setError(null)
    save.mutate({ minValue: min, maxValue: max })
  }

  return (
    <form className="flex flex-wrap items-center gap-2" onSubmit={submit}>
      <input
        className="pf-input pf-input--sm pf-input--num w-24"
        inputMode="decimal"
        aria-label={`${parameter} ${t('common.min')}`}
        placeholder={t('common.min')}
        value={draft.min}
        aria-invalid={!!error || undefined}
        onChange={(e) => allowReading(e.target.value.trim()) && setDraft({ ...draft, min: e.target.value.trim() })}
      />
      <span className="pf-faint">–</span>
      <input
        className="pf-input pf-input--sm pf-input--num w-24"
        inputMode="decimal"
        aria-label={`${parameter} ${t('common.max')}`}
        placeholder={t('common.max')}
        value={draft.max}
        aria-invalid={!!error || undefined}
        onChange={(e) => allowReading(e.target.value.trim()) && setDraft({ ...draft, max: e.target.value.trim() })}
      />
      {dirty && (
        <>
          <button type="submit" className="pf-btn pf-btn--primary pf-btn--sm" disabled={save.isPending}>
            {save.isPending ? <Spinner /> : <Icon.check aria-hidden />} {t('common.save')}
          </button>
          <button
            type="button"
            className="pf-btn pf-btn--ghost pf-btn--sm"
            onClick={() => {
              setDraft(saved)
              setError(null)
            }}
          >
            {t('common.cancel')}
          </button>
        </>
      )}
      {!dirty && !limit && <span className="pf-faint text-xs">{t('settings.noLimit')}</span>}
      {error && (
        <span className="pf-field__error" role="alert">
          {error}
        </span>
      )}
    </form>
  )
}

function LineLimitDialog(props: {
  type: ReportType
  parameter: string
  parameterLabel: string
  initialLine: number | null
  lines: Line[]
  limits: Limit[]
  onClose: () => void
  t: TFunction
}) {
  const { t } = props
  const update = useMastersUpdate()
  const find = (lineId: number | null) => props.limits.find((l) => l.reportType === props.type && l.parameter === props.parameter && l.lineId === lineId && lineId !== null)
  const [lineId, setLineId] = useState<number>(props.initialLine ?? props.lines[0]?.id ?? 0)
  const existing = find(lineId)
  const [min, setMin] = useState(existing?.minValue != null ? fmt(existing.minValue) : '')
  const [max, setMax] = useState(existing?.maxValue != null ? fmt(existing.maxValue) : '')
  const [error, setError] = useState<string | null>(null)
  const save = useMutation({
    mutationFn: (body: { minValue: number | null; maxValue: number | null }) =>
      api.put<Limit[]>('/admin/limits', { reportType: props.type, lineId, parameter: props.parameter, ...body }),
    onSuccess: (limits, body) => {
      update.setLimits(limits)
      update.afterLimits()
      toast.ok(body.minValue === null && body.maxValue === null ? t('settings.limitRemoved') : t('settings.limitSaved'))
      props.onClose()
    },
    onError: (err) => setError(errorMessage(err, t)),
  })

  function pickLine(id: number) {
    setLineId(id)
    const l = find(id)
    setMin(l?.minValue != null ? fmt(l.minValue) : '')
    setMax(l?.maxValue != null ? fmt(l.maxValue) : '')
  }

  function submit(clear = false) {
    if (clear) return save.mutate({ minValue: null, maxValue: null })
    const a = num(min)
    const b = num(max)
    if (a === 'bad' || b === 'bad') return setError(t('entry.tipInvalid'))
    if (a !== null && b !== null && a > b) return setError(t('settings.minAboveMax'))
    save.mutate({ minValue: a, maxValue: b })
  }

  return (
    <Modal
      open
      onOpenChange={(o) => !o && props.onClose()}
      title={t('settings.lineLimitTitle')}
      description={`${props.parameterLabel} · ${t('settings.lineLimitHint')}`}
      icon={Icon.limits}
      footer={
        <>
          {existing && (
            <button type="button" className="pf-btn pf-btn--quiet-danger mr-auto" onClick={() => submit(true)} disabled={save.isPending}>
              <Icon.remove aria-hidden /> {t('common.delete')}
            </button>
          )}
          <button type="button" className="pf-btn" onClick={props.onClose}>
            {t('common.cancel')}
          </button>
          <button type="button" className="pf-btn pf-btn--primary" onClick={() => submit()} disabled={save.isPending}>
            {save.isPending && <Spinner />} {t('common.save')}
          </button>
        </>
      }
    >
      <Field label={t('settings.line')} htmlFor="ll-line">
        <select id="ll-line" className="pf-select" value={lineId} onChange={(e) => pickLine(Number(e.target.value))}>
          {props.lines.map((l) => (
            <option key={l.id} value={l.id}>
              {l.code}
              {l.processLabel ? ` · ${l.processLabel}` : ''}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('common.min')} htmlFor="ll-min">
          <input id="ll-min" className="pf-input pf-input--num" inputMode="decimal" value={min} maxLength={6} onChange={(e) => setMin((p) => accept(e.target.value.trim(), p, allowReading))} />
        </Field>
        <Field label={t('common.max')} htmlFor="ll-max">
          <input id="ll-max" className="pf-input pf-input--num" inputMode="decimal" value={max} maxLength={6} onChange={(e) => setMax((p) => accept(e.target.value.trim(), p, allowReading))} />
        </Field>
      </div>
      {error && (
        <p className="pf-field__error" role="alert">
          {error}
        </p>
      )}
    </Modal>
  )
}

// ------------------------------------------------------------------ pick lists

function ListsTab({ masters, t }: { masters: Masters; t: TFunction }) {
  // Operators and QC supervisors are no longer lists: they are the operator and supervisor accounts (Users tab).
  return (
    <>
      <p className="pf-muted text-sm">{t('settings.listsIntro')}</p>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <VarietiesTab masters={masters} t={t} intro={false} />
      </div>
    </>
  )
}


// ------------------------------------------------------------------ rice reading times

const BUILT_IN_NIGHT = ['21:00', '00:00', '03:00', '06:00']
const MAX_TIMES = 12
/** Minutes in shift order: in the night shift the morning hours come after the evening ones. */
const shiftOrder = (time: string, night: boolean) => {
  const m = Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
  return night && m < 720 ? m + 1440 : m
}

function TimesTab({ masters, t }: { masters: Masters; t: TFunction }) {
  const update = useMastersUpdate()
  const saved = { day: masters.riceTimes, night: masters.riceNightTimes ?? BUILT_IN_NIGHT }
  const [day, setDay] = useState(saved.day)
  const [night, setNight] = useState(saved.night)
  const changed = day.join() !== saved.day.join() || night.join() !== saved.night.join()
  const save = useMutation({
    mutationFn: () => api.put<{ dayTimes: string[]; nightTimes: string[] }>('/admin/rice-times', { dayTimes: day, nightTimes: night }),
    onSuccess: (res) => {
      setDay(res.dayTimes)
      setNight(res.nightTimes)
      void update.refresh()
      toast.ok(t('settings.timesSaved'))
    },
    onError: (err) => toast.error(errorMessage(err, t)),
  })
  return (
    <>
      <p className="pf-muted text-sm">{t('settings.timesIntro')}</p>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <TimeListCard id="day" title={t('settings.dayTimes')} night={false} times={day} onChange={setDay} t={t} />
        <TimeListCard id="night" title={t('settings.nightTimes')} night times={night} onChange={setNight} t={t} />
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className="pf-btn" disabled={!changed || save.isPending} onClick={() => { setDay(saved.day); setNight(saved.night) }}>
          {t('common.cancel')}
        </button>
        <button type="button" className="pf-btn pf-btn--primary" disabled={!changed || save.isPending || !day.length || !night.length} onClick={() => save.mutate()}>
          {save.isPending ? <Spinner /> : <Icon.check aria-hidden />} {t('settings.saveTimes')}
        </button>
      </div>
    </>
  )
}

function TimeListCard(props: { id: string; title: string; night: boolean; times: string[]; onChange: (times: string[]) => void; t: TFunction }) {
  const { t, times } = props
  const [draft, setDraft] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const add = (e: FormEvent) => {
    e.preventDefault()
    const time = normalizeTime(draft)
    if (!time) return setProblem(t('validation.timeRange'))
    if (times.includes(time)) return setProblem(t('settings.timeTwice', { time: formatTime(time) }))
    if (times.length >= MAX_TIMES) return setProblem(t('settings.timesMax', { count: MAX_TIMES }))
    props.onChange([...times, time].sort((a, b) => shiftOrder(a, props.night) - shiftOrder(b, props.night)))
    setDraft('')
    setProblem(null)
  }
  const errorId = `times-${props.id}-error`
  return (
    <section className="pf-card flex flex-col">
      <header className="pf-card__header">
        <h2 className="pf-card__title">{props.title}</h2>
        <span className="pf-chip">{times.length}</span>
      </header>
      <ul className="pf-namelist">
        {times.map((time) => (
          <li key={time}>
            <span className="flex-1">{formatTime(time)}</span>
            <button
              type="button"
              className="pf-btn pf-btn--ghost pf-btn--sm pf-btn--icon"
              disabled={times.length === 1}
              onClick={() => props.onChange(times.filter((x) => x !== time))}
              aria-label={t('riceWizard.removeTimeLabel', { time: formatTime(time) })}
              title={times.length === 1 ? t('settings.timesMin') : t('riceWizard.removeTimeLabel', { time: formatTime(time) })}
            >
              <Icon.close aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <form className="mt-auto flex flex-wrap items-center gap-2 border-t border-[var(--pf-line)] p-[var(--pf-card-pad)]" onSubmit={add}>
        <TimeInput12
          id={`times-${props.id}`}
          inputClassName="pf-input w-24"
          size="md"
          ariaLabel={`${props.title}: ${t('settings.addTime')}`}
          invalid={!!problem}
          describedBy={problem ? errorId : undefined}
          value={draft}
          onChange={(v) => { setDraft(v); setProblem(null) }}
        />
        <button type="submit" className="pf-btn pf-btn--sm" disabled={!draft.trim()}>
          <Icon.add aria-hidden /> {t('common.add')}
        </button>
        {problem && (
          <span id={errorId} className="pf-field__error w-full" role="alert">
            {problem}
          </span>
        )}
      </form>
    </section>
  )
}
