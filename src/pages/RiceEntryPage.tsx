// Rice analysis, step by step (Figma 3.1 – 3.4): choose the day and shift, enter one reading (a line at a time)
// at each fixed time, then review the day sheet and submit it. Everything is saved as it is typed.
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { TFunction } from 'i18next'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/auth'
import { Icon } from '../components/icons'
import { TimeInput12 } from '../components/TimeInput12'
import { PickLists, ViewerAlert } from '../components/ReportBits'
import { toast } from '../components/toast'
import { BreachBar, CheckItem, DraftPill, LimitDialog, limitHint, ReadingField, Steps, SubmitCard, type Breach, type Step } from '../components/Wizard'
import { ConfirmDialog, DateStepper, Empty, errorMessage, Field, PageHeader, Segmented, Skeleton } from '../components/ui'
import { api, ApiError } from '../lib/api'
import { useAutosave, type BuildResult } from '../lib/autosave'
import { LineTracker } from '../lib/lineSaves'
import { formatDate,
  formatDateTime,
  formatTime, isISODate, normalizeTime, shiftOrder, todayISO } from '../lib/dates'
import { useLeaveGuard } from '../lib/hooks'
import { activeUnits, linesOf, lookupNames, RICE_GROUPS, riceGroupLabel, riceLabel, riceShortLabel, sourcesOf, tidySources, useMasters } from '../lib/masters'
import { SourcePicker } from '../components/SourcePicker'
import { downloadExcel, downloadPdf } from '../lib/exports'
import { average, breach, fmt, limitBook, parseValue, type LimitLookup } from '../lib/quality'
import type { Audit, Line, Limit,
  Masters, Param, ReportStatus, RiceLine, RiceReport, RiceReportRequest, Shift, SourceChoice } from '../lib/types'

const NIGHT_TIMES = ['21:00', '00:00', '03:00', '06:00']
const BROKEN_KEYS = ['brownRiceBroken', 'vta1Broken', 'vta2Broken', 'vta3Broken']
const PAIRS: Array<{ group: string; keys: [string, string] }> = [
  { group: 'silky1', keys: ['silky1Broken', 'silky1Dd'] },
  { group: 'silky2', keys: ['silky2Broken', 'silky2Dd'] },
  { group: 'final', keys: ['finalBroken', 'finalDd'] },
  { group: 'rejection', keys: ['rejectionWhite', 'rejectionPaddy'] },
]
const MOISTURE_KEYS = ['mc', 'kett']

interface RowForm {
  time: string
  values: Record<string, string>
  /** Sources of the not-mixed readings; undefined until the reading is first typed (it then copies the one before). */
  sources?: SourceChoice
}
interface LineForm {
  varietyLabel: string
  yielding: string
  rows: RowForm[]
}
type Form = Record<number, LineForm>
interface Meta {
  id: number
  status: ReportStatus
  audit: Audit
  outOfLimitCount: number
}

const metaOf = (r: RiceReport): Meta => ({ id: r.id, status: r.status, audit: r.audit, outOfLimitCount: r.outOfLimitCount })
const text = (v: number | null | undefined) => (v === null || v === undefined ? '' : fmt(v))
const hasValues = (row: RowForm | undefined) => !!row && Object.values(row.values).some((v) => parseValue(v).value !== null)

/**
 * The source choice a new reading starts with: that of the latest earlier reading of the same line (so a source
 * that is out of use stays out until the QC person changes it), or mixed.
 */
function inheritedSources(rows: RowForm[], time: string, night: boolean): SourceChoice {
  let best: RowForm | undefined
  for (const r of rows) {
    const rt = normalizeTime(r.time)
    if (!rt || !hasValues(r) || shiftOrder(rt, night) >= shiftOrder(time, night)) continue
    if (!best || shiftOrder(rt, night) > shiftOrder(normalizeTime(best.time)!, night)) best = r
  }
  return (
    best?.sources ?? (best ? inheritedSources(rows, normalizeTime(best.time)!, night) : {})
  )
}

/** The standard reading times of a shift: the organization's, or the built-in ones. */
const standardTimesOf = (masters: Masters | undefined, night: boolean) =>
  night ? (masters?.riceNightTimes ?? NIGHT_TIMES) : (masters?.riceTimes ?? [])
const sameTimes = (a: string[], b: string[]) =>
  a.length === b.length && [...a].sort().join() === [...b].sort().join()

function toForm(report: RiceReport | null, lines: Line[],
  standard: string[], shift: Shift): Form {
  const night = shift === 'NIGHT'
  const skipped = report?.skippedTimes ?? []
  const defaults = standard.filter((x) => !skipped.includes(x))
  const form: Form = {}
  for (const line of lines) {
    const saved = report?.lines.find((l) => l.lineId === line.id)
    const times = [...new Set([...defaults, ...(saved?.readings.map((r) => r.time) ?? [])])].sort((a, b) => shiftOrder(a, night) - shiftOrder(b, night))
    form[line.id] = {
      varietyLabel: saved?.varietyLabel ?? line.defaultVariety ?? '',
      yielding: text(saved?.yielding),
      rows: times.map((time) => {
        const reading = saved?.readings.find((r) => r.time === time)
        const values: Record<string, string> = {}
        for (const [k, v] of Object.entries(reading?.values ?? {})) values[k] = text(v)
        return { time, values, sources: reading ? { ...(reading.sources ?? {}) } : undefined }
      }),
    }
  }
  return form
}

/** Whether a line has its own limit for a reading (it then wins over the all-lines one). */
const ownLimit = (limits: Limit[], lineId: number, key: string) => limits.some((l) => l.reportType === 'RICE' && l.lineId === lineId && l.parameter === key)

export default function RiceEntryPage() {
  const { t, i18n } = useTranslation()
  const { canEdit, canManageReports: isAdmin } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [search, setSearch] = useSearchParams()
  const masters = useMasters()

  const units = activeUnits(masters.data)
  const unitId = Number(search.get('unit')) || units[0]?.id || null
  const unit = units.find((u) => u.id === unitId)
  const dateParam = search.get('date')
  const date = isISODate(dateParam) ? dateParam : todayISO()
  const shift: Shift = search.get('shift') === 'NIGHT' ? 'NIGHT' : 'DAY'
  const night = shift === 'NIGHT'
  const key = `${unitId}|${date}|${shift}`
  const stepParam = Number(search.get('step'))

  const lines = useMemo(() => linesOf(masters.data, unitId, 'RICE'), [masters.data, unitId])
  const params = useMemo(() => masters.data?.riceParams ?? [], [masters.data])
  const paramOf = useMemo(() => new Map(params.map((p) => [p.key, p])), [params])
  const limits = useMemo(() => limitBook(masters.data?.limits ?? [], 'RICE'), [masters.data])
  const standardTimes = useMemo(() => standardTimesOf(masters.data, night), [night, masters.data])

  const report = useQuery({
    queryKey: ['rice-report', unitId, date, shift],
    queryFn: ({ signal }) => api.get<RiceReport | null>('/rice-reports', { unitId, date, shift }, signal),
    enabled: unitId !== null,
    refetchOnWindowFocus: false,
  })

  // skipped: standard times left out of this report (removed with ×); savedSkipped: as the server has them.
  const [loaded, setLoaded] = useState<{ key: string; form: Form; meta: Meta | null
    skipped: string[]
  } | null>(null)
  const current = loaded?.key === key ? loaded : null
  const savedSkipped = useRef<string[]>([])
  const skipped = current?.skipped
  const defaultTimes = useMemo(
    () => standardTimes.filter((x) => !(skipped ?? []).includes(x)),
    [standardTimes, skipped],
  )
  const meta = current?.meta ?? null
  const locked = meta?.status === 'SUBMITTED'
  const readOnly = !canEdit || locked
  // Each rice mill is saved and submitted on its own (several QC people can share one report).
  const tracker = useRef(new LineTracker()).current
  const lineLocked = (lineId: number) => tracker.locked(lineId)
  // A submitted report opens on its review; step 1 stays reachable to pick another day or unit.
  const step: Step = stepParam === 1 ? 1 : locked ? 3 : stepParam === 3 ? 3 : 2

  // The version of the report on this screen, updated the moment a save answers (a ref, so a save that follows
  // straight after another never sends an out-of-date one).
  const versionRef = useRef<number | null>(null)
  // Someone else saved in between (409): show the latest report instead of overwriting their work.
  const reloadLatest = () => {
    void report.refetch().then(() => setLoaded(null))
  }

  /** Every line of the form as it would be sent (or the first problem that stops a save). */
  const buildLines = (form: Form): RiceLine[] | { error: string } => {
    const out: RiceLine[] = []
    for (const line of lines) {
      const f = form[line.id]
      if (!f) continue
      const readings: RiceLine['readings'] = []
      const seen = new Set<string>()
      for (const row of f.rows) {
        const values: Record<string, number | null> = {}
        let any = false
        for (const p of params) {
          const parsed = parseValue(row.values[p.key])
          if (parsed.invalid) return { error: t('validation.fixReading', { line: line.code, time: formatTime(row.time) }) }
          values[p.key] = parsed.value
          if (parsed.value !== null) any = true
        }
        if (!any) continue
        const time = normalizeTime(row.time)
        if (!time) return { error: t('rice.timeMissing', { line: line.code }) }
        if (seen.has(time)) return { error: t('rice.duplicateTime', { time: formatTime(time), line: line.code }) }
        seen.add(time)
        const sources = tidySources(masters.data, row.sources ?? inheritedSources(f.rows, time, night))
        readings.push({ time, values, ...(Object.keys(sources).length ? { sources } : {}) })
      }
      const y = parseValue(f.yielding)
      if (y.invalid) return { error: t('validation.fixYielding', { line: line.code }) }
      out.push({ lineId: line.id, varietyLabel: f.varietyLabel.trim() || null, yielding: y.value, readings })
    }
    return out
  }

  /** Starts tracking a report as loaded (its lines as the screen would send them, and their versions). */
  const track = (res: RiceReport | null, form: Form) => {
    const built = buildLines(form)
    tracker.load(Array.isArray(built) ? built : [], res?.lines ?? [])
    savedSkipped.current = res?.skippedTimes ?? []
  }

  const build = (): BuildResult<RiceReportRequest> => {
    if (!current || unitId === null) return null
    const built = buildLines(current.form)
    if (!Array.isArray(built)) return built
    const changed = tracker.changed(built)
    const skippedChanged = !sameTimes(current.skipped, savedSkipped.current)
    if (changed.length === 0 && !skippedChanged) return null
    return { request: { unitId, reportDate: date, shift, lines: changed, version: versionRef.current,
        ...(skippedChanged ? { skippedTimes: current.skipped } : {}),
      } }
  }

  const onSaved = (res: RiceReport) => {
    versionRef.current = res.version
    tracker.afterSave(res.lines)
    savedSkipped.current = res.skippedTimes ?? []
    queryClient.setQueryData(['rice-report', res.unitId, res.reportDate, res.shift], res)
    const savedKey = `${res.unitId}|${res.reportDate}|${res.shift}`
    setLoaded((prev) => (prev && prev.key === savedKey ? { ...prev, meta: metaOf(res) } : prev))
    void queryClient.invalidateQueries({ queryKey: ['reports'] })
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
  }

  const autosave = useAutosave<RiceReportRequest, RiceReport>({ build, save: (req) => api.put<RiceReport>('/rice-reports', req), onSaved })
  const { reset, touch } = autosave
  useEffect(() => {
    const err = autosave.state.error
    if (autosave.state.phase !== 'error' || !(err instanceof ApiError) || err.status !== 409) return
    toast.error(errorMessage(err, t))
    reloadLatest()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autosave.state.phase, autosave.state.error])
  useLeaveGuard(autosave.pending)

  useEffect(() => {
    if (!report.isSuccess || !masters.data || unitId === null || loaded?.key === key) return
    versionRef.current = report.data?.version ?? null
    const form = toForm(report.data, lines,
      standardTimesOf(masters.data, night), shift)
    track(report.data, form)
    setLoaded({ key, form, meta: report.data ? metaOf(report.data) : null,
      skipped: report.data?.skippedTimes ?? [],
    })
    reset()
    // track() only reads the lines and masters already listed here
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report.isSuccess, report.data, masters.data, unitId, key, loaded?.key, lines, shift, reset])

  // ---------------------------------------------------------------- what has been entered

  const times = useMemo(() => {
    const all = new Set(defaultTimes)
    if (current) for (const line of lines) for (const r of current.form[line.id]?.rows ?? []) if (normalizeTime(r.time)) all.add(normalizeTime(r.time)!)
    return [...all].sort((a, b) => shiftOrder(a, night) - shiftOrder(b, night))
  }, [current, lines, defaultTimes, night])

  const rowOf = useCallback((lineId: number, time: string) => current?.form[lineId]?.rows.find((r) => normalizeTime(r.time) === time), [current])
  const done = (lineId: number, time: string) => hasValues(rowOf(lineId, time))
  const expected = lines.length * defaultTimes.length
  let savedCount = 0
  for (const line of lines) for (const time of times) if (done(line.id, time)) savedCount++
  const remaining = Math.max(0, expected - savedCount)

  const breachesOf = useCallback(
    (lineId: number, row: RowForm | undefined): Breach[] => {
      if (!row) return []
      const out: Breach[] = []
      for (const p of params) {
        const parsed = parseValue(row.values[p.key])
        const range = limits(lineId, p.key)
        const side = parsed.invalid ? null : breach(range, parsed.value)
        if (side && range && parsed.value !== null) out.push({ key: p.key, label: riceLabel(t, p), value: parsed.value, range, side })
      }
      return out
    },
    [params, limits, t],
  )

  // ---------------------------------------------------------------- selection (line + time being typed)

  const firstOpen = useCallback(() => {
    for (const time of times) for (const line of lines) if (!done(line.id, time)) return { lineId: line.id, time }
    return { lineId: lines[0]?.id ?? 0, time: times[times.length - 1] ?? defaultTimes[0] ?? '09:00' }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [times, lines, current])
  const [sel, setSel] = useState<{ key: string; lineId: number; time: string } | null>(null)
  useEffect(() => {
    if (current && lines.length && sel?.key !== key) setSel({ key, ...firstOpen() })
  }, [current, lines.length, sel?.key, key, firstOpen])
  const selLine = lines.find((l) => l.id === sel?.lineId) ?? lines[0]
  const selTime = sel?.time ?? times[0]
  // Another mill or time (Save & next, the mill buttons, a cell of the overview): back to the top, where its form starts.
  useEffect(() => {
    if (step === 2 && window.scrollY > 0)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    // only when the reading changes, not on every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel?.lineId, sel?.time])
  // A submitted rice mill stays locked while the others of the report can still be recorded.
  const selLocked = !!selLine && lineLocked(selLine.id)
  const lineReadOnly = readOnly || selLocked

  const update = useCallback(
    (lineId: number, fn: (line: LineForm) => LineForm) => {
      setLoaded((prev) => (prev ? { ...prev, form: { ...prev.form, [lineId]: fn(prev.form[lineId]) } } : prev))
      touch()
    },
    [touch],
  )
  /** Changes the reading being typed; its source choice is fixed (copied from the reading before) on the first change. */
  const changeRow = (fn: (row: RowForm) => RowForm) => {
    if (!selLine || !selTime) return
    update(selLine.id, (line) => {
      const idx = line.rows.findIndex((r) => normalizeTime(r.time) === selTime)
      const row = idx >= 0 ? line.rows[idx] : { time: selTime, values: {} }
      const next = fn({ ...row, sources: row.sources ?? inheritedSources(line.rows, selTime, night) })
      const rows = idx >= 0 ? line.rows.map((r, i) => (i === idx ? next : r)) : [...line.rows, next]
      return { ...line, rows }
    })
  }
  const setValue = (paramKey: string, value: string) => changeRow((r) => ({ ...r, values: { ...r.values, [paramKey]: value } }))
  const setSources = (paramKey: string, names: string[] | undefined) =>
    changeRow((r) => {
      const sources = { ...(r.sources ?? {}) }
      if (names) sources[paramKey] = names
      else delete sources[paramKey]
      return { ...r, sources }
    })
  /** The sources shown for a reading: its own choice, or (not typed yet) the one it will start with. */
  const sourcesFor = (lineId: number, time: string): SourceChoice => {
    const row = rowOf(lineId, time)
    return (
      row?.sources ?? inheritedSources(current?.form[lineId]?.rows ?? [], time, night)
    )
  }
  const clearReading = () => {
    if (!selLine || !selTime) return
    update(selLine.id, (line) => ({ ...line, rows: line.rows.map((r) => (normalizeTime(r.time) === selTime ? { ...r, values: {}, sources: undefined } : r)) }))
  }
  const addTime = (raw: string) => {
    const time = normalizeTime(raw)
    if (!time) return toast.error(t('riceWizard.badTime'))
    if (!times.includes(time)) {
      setLoaded((prev) => {
        if (!prev) return prev
        const form: Form = {}
        for (const [id, line] of Object.entries(prev.form)) form[Number(id)] = line.rows.some(
            (r) => normalizeTime(r.time) === time,
          )
            ? line
            : { ...line, rows: [...line.rows, { time, values: {} }] }
        // A standard time removed earlier comes back as a standard time again.
        return { ...prev, form,
          skipped: prev.skipped.filter((x) => x !== time),
        }
      })
      touch()
    }
    setSel((s) => (s ? { ...s, time } : s))
  }

  // Any time can be removed from this report: an added one, or a standard one (no reading at that time today).
  // Readings at that time are deleted on every mill this person may still change; a submitted mill keeps its own.
  const [removing, setRemoving] = useState<string | null>(null)
  const removable = () => !readOnly && times.length > 1
  const readingsAt = (time: string) => lines.filter((l) => done(l.id, time))
  const removeTime = (time: string) => {
    setRemoving(null)
    const kept = readingsAt(time).filter((l) => lineLocked(l.id))
      setLoaded((prev) => {
        if (!prev) return prev
      const form: Form = {}
      for (const [id, line] of Object.entries(prev.form)) {
        // A submitted mill keeps its readings; its empty row goes, so the time disappears when nobody has a reading.
        const drop = (r: RowForm) =>
          normalizeTime(r.time) === time &&
          (!lineLocked(Number(id)) || !hasValues(r))
        form[Number(id)] = { ...line, rows: line.rows.filter((r) => !drop(r)) }
      }
      const skipped =
        standardTimes.includes(time) && !prev.skipped.includes(time)
          ? [...prev.skipped, time]
          : prev.skipped
      return { ...prev, form, skipped }
    })
    touch()
    if (selTime === time)
      setSel((s) =>
        s ? { ...s, time: times.find((x) => x !== time) ?? time } : s,
      )
    if (kept.length)
      toast.info(
        t('riceWizard.timeKept', {
          time: formatTime(time),
          lines: kept.map((l) => l.code).join(', '),
        }),
      )
    else toast.ok(t('riceWizard.timeRemoved', { time: formatTime(time) }))
  }
  const askRemoveTime = (time: string) => {
    const editable = readingsAt(time).filter((l) => !lineLocked(l.id))
    if (editable.length) setRemoving(time)
    else removeTime(time)
  }

  // ---------------------------------------------------------------- saving a reading, with the limit check

  const confirmed = useRef(new Set<string>())
  const [dialog, setDialog] = useState<{ breach: Breach; then: () => void } | null>(null)
  const nextAfter = (lineId: number, time: string) => {
    const li = lines.findIndex((l) => l.id === lineId)
    if (li >= 0 && li < lines.length - 1) return { lineId: lines[li + 1].id, time }
    const ti = times.indexOf(time)
    if (ti >= 0 && ti < times.length - 1) return { lineId: lines[0].id, time: times[ti + 1] }
    return null
  }
  const next = selLine && selTime ? nextAfter(selLine.id, selTime) : null

  async function saveReading(go: boolean) {
    if (!selLine || !selTime) return
    const pending = breachesOf(selLine.id, rowOf(selLine.id, selTime)).find((b) => !confirmed.current.has(`${selLine.id}|${selTime}|${b.key}|${b.value}`))
    const finish = async () => {
      const ok = await autosave.flush()
      if (!ok) return toast.error(t('entry.saveFailed'))
      toast.ok(t('riceWizard.readingSaved', { line: selLine.code, time: formatTime(selTime),
        }))
      if (!go) return
      if (next) setSel({ key, ...next })
      else setStep(3)
    }
    if (pending) {
      setDialog({
        breach: pending,
        then: () => {
          confirmed.current.add(`${selLine.id}|${selTime}|${pending.key}|${pending.value}`)
          void saveReading(go)
        },
      })
      return
    }
    await finish()
  }

  // ---------------------------------------------------------------- navigation

  async function go(changes: Record<string, string | null>) {
    if (!(await autosave.flush())) toast.error(t('entry.saveFailed'))
    const p = new URLSearchParams(search)
    for (const [k, v] of Object.entries(changes)) {
      if (v === null) p.delete(k)
      else p.set(k, v)
    }
    setSearch(p, { replace: true })
    window.scrollTo({ top: 0 })
  }
  const setStep = (s: Step) => void go({ step: s === 2 ? null : String(s), date, shift, ...(unitId ? { unit: String(unitId) } : {}) })
  const openCell = (lineId: number, time: string) => {
    setSel({ key, lineId, time })
    setStep(2)
  }

  async function act<T>(fn: () => Promise<T>, doneMsg: string): Promise<T | undefined> {
    try {
      const res = await fn()
      toast.ok(doneMsg)
      return res
    } catch (err) {
      toast.error(errorMessage(err, t))
      if (err instanceof ApiError && err.status === 409) reloadLatest()
      return undefined
    }
  }
  const replaceWith = (res: RiceReport) => {
    versionRef.current = res.version
    queryClient.setQueryData(['rice-report', res.unitId, res.reportDate, res.shift], res)
    const form = toForm(res, lines,
      standardTimesOf(masters.data, night), shift)
    track(res, form)
    setLoaded({ key, form, meta: metaOf(res),
      skipped: res.skippedTimes ?? [],
    })
    reset()
    void queryClient.invalidateQueries({ queryKey: ['reports'] })
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
  }
  const [deleting, setDeleting] = useState(false)
  async function deleteDraft() {
    if (!meta) return
    const ok = await act(() => api.del(`/rice-reports/${meta.id}`).then(() => true), t('entry.deleted'))
    setDeleting(false)
    if (ok) {
      queryClient.setQueryData(['rice-report', unitId, date, shift], null)
      versionRef.current = null
      // Someone limited to some rice mills clears only theirs; the rest of the report may still be there.
      void report.refetch().then(() => setLoaded(null))
      reset()
      void queryClient.invalidateQueries({ queryKey: ['reports'] })
    }
  }

  // ---------------------------------------------------------------- page

  if(masters.isError) return (
      <Empty icon={Icon.error} title={t('errors.loadFailed')} text={errorMessage(masters.error, t)} />
    )

  const longDate = formatDate(date, i18n.language, 'long')
  const shortDate = formatDate(date, i18n.language, 'short')
  const shiftName = t(`shift.${shift}`)
  const lastTime = defaultTimes[defaultTimes.length - 1] ?? ''
  const firstCode = lines[0]?.code ?? ''
  const lastCode = lines[lines.length - 1]?.code ?? ''

  const flaggedAll = current ? lines.flatMap((l) => times.flatMap((time) => breachesOf(l.id, rowOf(l.id, time)).map((b) => ({ ...b, line: l.code, time })))) : []

  const header = (
    <PageHeader
      eyebrow={`${t('nav.rice')} · ${unit?.name ?? ''}`}
      title={step === 1 ? t('riceWizard.chooseTitle') : step === 2 ? t('riceWizard.enterTitle') : t('riceWizard.reviewTitle')}
      description={
        step === 3
          ? t('riceWizard.reviewSubtitle', { date: longDate, shift: shiftName, done: savedCount, total: expected })
          : lines.length
            ? t('riceWizard.subtitle', { date: longDate, shift: shiftName, first: firstCode, last: lastCode })
            : t('riceWizard.subtitleNoLines', { date: longDate, shift: shiftName })
      }
      actions={<DraftPill status={meta?.status ?? null} save={autosave.state} />}
    />
  )

  const steps = (
    <Steps
      current={step}
      complete={locked && step === 3}
      onGo={locked ? (s) => s === 1 && setStep(1) : setStep}
      steps={[
        {
          title: t('riceWizard.chooseTitle'),
          detail: step === 1 ? t('riceWizard.chooseDetail') : `${shortDate} · ${shiftName} · ${unit?.name ?? ''}`,
          action:
            step !== 1 ? (
              <button type="button" className="pf-steps__change" onClick={() => setStep(1)}>
                {t('wizard.change')}
              </button>
            ) : undefined,
        },
        { title: t('riceWizard.enterTitle'), detail: step > 2 ? t('riceWizard.progress', { done: savedCount, total: expected }) : t('riceWizard.enterDetail') },
        { title: t('riceWizard.reviewTitle'), detail: locked
            ? meta?.audit.submittedBy
              ? t('wizard.submittedDetail', {
                  name: meta.audit.submittedBy,
                  time: formatDateTime(meta.audit.submittedAt, i18n.language),
                })
              : t('wizard.submittedLocked')
            : t('riceWizard.reviewDetail') },
      ]}
    />
  )

  // Step 1 (unit, day, shift); also shown above the "no lines" message so another unit can be picked.
  const chooseCard = (
      <section className="pf-card pf-card--pad pf-wizard-card pf-rise-2" aria-labelledby="choose-title">
        <h2 id="choose-title" className="pf-card__title">
          {t('riceWizard.chooseCard')}
        </h2>
        <p className="pf-muted text-[length:var(--pf-text-sm)]">{t('riceWizard.chooseHelp')}</p>
        <div className="flex flex-wrap items-end gap-4">
          {units.length > 1 && (
            <Field label={t('common.unit')} htmlFor="rice-unit">
              <select id="rice-unit" className="pf-select w-40" value={unitId ?? ''} onChange={(e) => void go({ unit: e.target.value, step: '1' })}>
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <DateStepper label={t('common.date')} value={date} onChange={(d) => void go({ date: d, step: '1' })} />
          <div className="pf-field">
            <span className="pf-field__label">{t('common.shift')}</span>
            <Segmented
              label={t('common.shift')}
              value={shift}
              onChange={(s) => void go({ shift: s, step: '1' })}
              options={[
                { value: 'DAY', label: t('shift.DAY'), icon: Icon.harvest },
                { value: 'NIGHT', label: t('shift.NIGHT'), icon: Icon.controlRoom },
              ]}
            />
          </div>
        </div>
        <div className="pf-alert pf-alert--info">
          <Icon.info aria-hidden />
          <div className="pf-alert__body">
            {meta?.status === 'SUBMITTED'
              ? t('riceWizard.existingSubmitted')
              : meta
                ? t('riceWizard.existingDraft', { done: savedCount, total: expected })
                : t('riceWizard.existingNone')}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="pf-btn pf-btn--primary pf-btn--lg" disabled={lines.length === 0} onClick={() => setStep(locked ? 3 : 2)}>
            {locked ? t('riceWizard.reviewTitle') : t('riceWizard.enterTitle')}
            <Icon.forward aria-hidden />
          </button>
          {canEdit && meta?.status === 'DRAFT' && (
            <button type="button" className="pf-btn pf-btn--ghost pf-btn--lg pf-btn--danger-text" onClick={() => setDeleting(true)}>
              <Icon.remove aria-hidden />
              {t('entry.deleteDraft')}
            </button>
          )}
        </div>
        <ConfirmDialog open={deleting} onOpenChange={setDeleting} title={t('entry.deleteTitle')} body={t('entry.deleteBody')} confirmLabel={t('entry.deleteDraft')} tone="danger" icon={Icon.remove} onConfirm={() => void deleteDraft()} />
      </section>
  )

  if (report.isError)
    return (
      <>
        {header}
        <Empty icon={Icon.error} title={t('entry.loadFailed')} text={errorMessage(report.error, t)} action={<button className="pf-btn" onClick={() => void report.refetch()}>{t('common.retry')}</button>} />
      </>
    )

  // A unit without rice mills: say so (instead of waiting for a mill that never comes); step 1 can pick another unit.
  if (current && lines.length === 0)
    return (
      <>
        {header}
        {steps}
        {chooseCard}
        <div className="pf-card">
          <Empty icon={Icon.lists} title={t('entry.noRiceLines', { unit: unit?.name ?? '' })} text={t('entry.noLinesHelp')} />
        </div>
      </>
    )

  if (!current || !selLine || !selTime)
    return (
      <>
        {header}
        {steps}
        <Skeleton style={{ height: '36rem', borderRadius: 'var(--pf-radius-card)' }} />
      </>
    )

  return (
    <>
      <PickLists masters={masters.data} />
      {header}
      {steps}
      {!canEdit && <ViewerAlert />}

      {step === 1 && chooseCard}

      {step === 2 && (
        <div className="pf-wizard-grid">
          <section className="pf-card pf-card--pad pf-wizard-card pf-rise-2" aria-labelledby="reading-title">
            <div className="flex items-center justify-between gap-3">
              <h2 id="reading-title" className="pf-card__title">
                {t('riceWizard.reading')}
              </h2>
              <span className="pf-chip pf-chip--lg">
                {selLine.code} · {formatTime(selTime)}
              </span>
            </div>
            <div className="pf-alert pf-alert--ok pf-alert--soft">
              <Icon.info aria-hidden />
              <div className="pf-alert__body">{t('riceWizard.intro', { times: defaultTimes.map(formatTime).join(', ') })}</div>
            </div>

            <div className="pf-wizard-section">
              <span className="pf-wizard-section__label">{t('riceWizard.readingTime')}</span>
              <TimePicker times={times} value={selTime} done={(time) => lines.every((l) => done(l.id, time))} onPick={(time) => setSel({ key, lineId: selLine.id, time })} onAdd={addTime}
                removable={removable}
                onRemove={askRemoveTime}
                readOnly={readOnly} t={t}
              />
              <ConfirmDialog
                open={removing !== null}
                onOpenChange={(o) => !o && setRemoving(null)}
                title={t('riceWizard.removeTimeTitle', {
                  time: removing ? formatTime(removing) : '',
                })}
                body={t('riceWizard.removeTimeBody', {
                  lines: removing
                    ? readingsAt(removing)
                        .filter((l) => !lineLocked(l.id))
                        .map((l) => l.code)
                        .join(', ')
                    : '',
                })}
                confirmLabel={t('riceWizard.removeTime')}
                tone="danger"
                icon={Icon.remove}
                onConfirm={() => removing && removeTime(removing)} />
              <span className="pf-field__hint">{t('riceWizard.timeNote')}</span>
            </div>

            <div className="pf-wizard-section">
              <span className="pf-wizard-section__label">{t('riceWizard.millLine')}</span>
              <div className="pf-line-picker" role="radiogroup" aria-label={t('riceWizard.millLine')}>
                {lines.map((l) => (
                  <button key={l.id} type="button" role="radio" aria-checked={l.id === selLine.id} className="pf-line-picker__btn" onClick={() => setSel({ key, lineId: l.id, time: selTime })}>
                    <span className="pf-line-picker__code">{l.code}</span>
                    <span className="pf-line-picker__sub">{current.form[l.id]?.varietyLabel || l.defaultVariety || ''}</span>
                    {lineLocked(l.id) ? (
                      <Icon.lock aria-label={t('lineState.submitted')} className="pf-line-picker__done" />
                    ) : (
                      done(l.id, selTime) && (
                        <Icon.check aria-hidden className="pf-line-picker__done" />
                      )
                    )}
                  </button>
                ))}
              </div>
            </div>

            {selLocked && (
              <div className="pf-alert" role="status">
                <Icon.lock aria-hidden />
                <div className="pf-alert__body">
                  {t('lineState.lockedNote', { line: selLine.code, name: tracker.state(selLine.id)?.submittedBy ?? '' })}
                </div>
              </div>
            )}

            <div className="pf-reading-grid">
              <div className="pf-field">
                <label className="pf-field__label" htmlFor="rice-variety">
                  {t('entry.variety')}
                </label>
                <select
                  id="rice-variety"
                  className="pf-select pf-select--lg"
                  value={current.form[selLine.id]?.varietyLabel ?? ''}
                  disabled={lineReadOnly}
                  onChange={(e) => update(selLine.id, (l) => ({ ...l, varietyLabel: e.target.value }))}
                >
                  <option value="">{t('wizard.select')}</option>
                  {[...new Set([...(current.form[selLine.id]?.varietyLabel ? [current.form[selLine.id].varietyLabel] : []), ...lookupNames(masters.data, 'VARIETY')])].map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <ReadingField
                id="rice-yielding"
                label={t('rice.yielding')}
                value={current.form[selLine.id]?.yielding ?? ''}
                onChange={(v) => update(selLine.id, (l) => ({ ...l, yielding: v }))}
                unit="%"
                range={null}
                hint={t('riceWizard.yieldingHint')}
                readOnly={lineReadOnly}
              />
            </div>

            <ReadingGroup title={t('riceWizard.brokenRice')} note={t('riceWizard.brokenNote')}>
              <div className="pf-reading-grid">
                {BROKEN_KEYS.map((k) => reading(k))}
              </div>
            </ReadingGroup>

            <ReadingGroup title={t('riceWizard.silky')} note={t('riceWizard.silkyNote')}>
              <div className="pf-pair-grid">
                {PAIRS.map((pair) => (
                  <div key={pair.group} className="pf-pair" role="group" aria-labelledby={`pair-${pair.group}`}>
                    <div id={`pair-${pair.group}`} className="pf-pair__title">
                      {riceGroupLabel(t, pair.group)}
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      {pair.keys.map((k) => reading(k, true))}
                    </div>
                  </div>
                ))}
              </div>
            </ReadingGroup>

            <ReadingGroup title={t('riceWizard.moisture')}>
              <div className="pf-reading-grid">
                {MOISTURE_KEYS.map((k) => reading(k))}
              </div>
            </ReadingGroup>

            <BreachBar items={breachesOf(selLine.id, rowOf(selLine.id, selTime))} />

            {!readOnly && !selLocked && (
              <div className="pf-wizard-actions">
                <button type="button" className="pf-btn pf-btn--ghost pf-btn--lg" onClick={clearReading} disabled={!done(selLine.id, selTime)}>
                  {t('wizard.clear')}
                </button>
                <span className="flex-1" />
                <button type="button" className="pf-btn pf-btn--lg" onClick={() => void saveReading(false)} disabled={!done(selLine.id, selTime)}>
                  {t('riceWizard.saveReading')}
                </button>
                <button type="button" className="pf-btn pf-btn--primary pf-btn--lg" onClick={() => void saveReading(true)} disabled={!done(selLine.id, selTime)}>
                  {next ? t('riceWizard.saveNext', { line: lines.find((l) => l.id === next.lineId)?.code, time: formatTime(next.time),
                      }) : t('riceWizard.saveLast')}
                  <Icon.forward aria-hidden />
                </button>
              </div>
            )}
          </section>

          <aside className="pf-wizard-side">
            <section className="pf-card pf-card--pad pf-rise-2" aria-labelledby="today-readings">
              <h2 id="today-readings" className="pf-card__title">
                {t('riceWizard.todayTitle')}
              </h2>
              <p className="pf-muted text-[length:var(--pf-text-sm)]">
                {t('riceWizard.progress', { done: savedCount, total: expected })}{' '}
                ·{' '}
                {t('riceWizard.typing', { line: selLine.code, time: formatTime(selTime),
                })}
              </p>
              <div className="pf-progress" aria-hidden>
                <span style={{ width: `${expected ? Math.min(100, (savedCount / expected) * 100) : 0}%` }} />
              </div>
              <table className="pf-matrix">
                <thead>
                  <tr>
                    <th scope="col">{t('reports.line')}</th>
                    {times.map((time) => (
                      <th key={time} scope="col">
                        {formatTime(time)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l) => (
                    <tr key={l.id}>
                      <th scope="row">
                        <span className="pf-code">{l.code}</span>
                      </th>
                      {times.map((time) => {
                        const isSel = l.id === selLine.id && time === selTime
                        const state = isSel ? 'current' : breachesOf(l.id, rowOf(l.id, time)).length ? 'flag' : done(l.id, time) ? 'done' : 'todo'
                        return (
                          <td key={time}>
                            <button type="button" className="pf-matrix__cell" data-state={state} onClick={() => setSel({ key, lineId: l.id, time })} aria-label={`${l.code} ${formatTime(time)}: ${t(`riceWizard.cell.${state}`)}`}>
                              {state === 'done' ? (
                                <Icon.check aria-hidden />
                              ) : state === 'flag' ? (
            <Icon.flag aria-hidden />
                              ) : state === 'current' ? (
                                '•'
                              ) : (
                                '–'
                              )}
                            </button>
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <section className="pf-card pf-card--pad pf-rise-3" aria-labelledby="reading-times">
              <h2 id="reading-times" className="pf-card__title">
                {t('riceWizard.timesTitle')}
              </h2>
              <ul className="pf-time-list">
                {times.map((time, i) => {
                  const n = lines.filter((l) => done(l.id, time)).length
                  const isSel = time === selTime
                  const [h, m] = time.split(':').map(Number)
                  const remind = `${String((h + 23) % 24).padStart(2, '0')}:${String(m + 50 >= 60 ? m - 10 : m + 50).padStart(2, '0')}`
                  return (
                    <li key={time} className="pf-time-list__item" data-state={isSel ? 'current' : n === lines.length ? 'done' : undefined}>
                      <span className="pf-time-list__icon" aria-hidden>
                        {isSel ? (
                          <Icon.clock />
                        ) : n === lines.length ? (
                          <Icon.check />
                        ) : (
                          <Icon.bell />
                        )}
                      </span>
                      <span>
                        <strong>{formatTime(time)}</strong>
                        <small>
                          {isSel
                            ? t('riceWizard.timeNow', { first: firstCode, last: lastCode })
                            : n > 0
                              ? t('riceWizard.timeDone', { done: n, total: lines.length })
                              : t('riceWizard.reminder', { time: formatTime(remind),
                                })}
                          {i === times.length - 1 ? ` · ${t('riceWizard.lastReading')}`
                            : ''}
                        </small>
                      </span>
                    </li>
                  )
                })}
              </ul>
            </section>

            <section className="pf-card pf-card--pad pf-rise-3" aria-labelledby="after-last">
              <h2 id="after-last" className="pf-card__title">
                {t('riceWizard.afterTitle', { time: formatTime(lastTime) })}
              </h2>
              <p className="pf-muted text-[length:var(--pf-text-sm)]">{t('riceWizard.afterBody')}</p>
              <button type="button" className={`pf-btn pf-btn--lg pf-btn--block ${remaining === 0 ? 'pf-btn--primary' : 'pf-btn--quiet'}`} onClick={() => setStep(3)}>
                {remaining === 0 ? t('riceWizard.reviewTitle') : `${t('riceWizard.reviewTitle')} · ${t('riceWizard.toGo', { count: remaining })}`}
                {remaining === 0 && <Icon.forward aria-hidden />}
              </button>
            </section>
          </aside>
        </div>
      )}

      {step === 3 && (
        <>
          {/* Once submitted the checklist has done its job: only the submitted card (view, download, reopen) stays. */}
          <div className={
              locked
                ? 'pf-wizard-grid pf-wizard-grid--single'
                : 'pf-wizard-grid'
            }
          >
            {!locked && (
            <section className="pf-card pf-card--pad pf-wizard-card pf-rise-2" aria-labelledby="before-submit">
              <h2 id="before-submit" className="pf-card__title">
                {t('wizard.beforeSubmit')}
              </h2>
              <ul className="pf-checks">
                <CheckItem
                  tone={remaining === 0 ? 'ok' : 'todo'}
                  title={remaining === 0 ? t('riceWizard.allIn', { total: expected }) : t('riceWizard.someIn', { done: savedCount, total: expected })}
                  detail={
                    remaining === 0
                      ? t('riceWizard.allInDetail', { lines: lines.length, times: defaultTimes.map(formatTime).join(', ') })
                      : t('riceWizard.missing', {
                          list: lines
                            .flatMap((l) => defaultTimes.filter((time) => !done(l.id, time)).map((time) => `${l.code} ${formatTime(time)}`,
                                  ))
                            .slice(0, 8)
                            .join(' · '),
                        })
                  }
                />
                {(() => {
                  const missing = lines.filter((l) => !current.form[l.id]?.varietyLabel.trim() || parseValue(current.form[l.id]?.yielding).value === null)
                  return (
                    <CheckItem
                      tone={missing.length === 0 ? 'ok' : 'todo'}
                      title={missing.length === 0 ? t('riceWizard.varietySet') : t('riceWizard.varietyMissing', { lines: missing.map((l) => l.code).join(', ') })}
                      detail={lines.map((l) =>
                              `${l.code} ${fmt(parseValue(current.form[l.id]?.yielding).value) || '—'}`,
                          ).join(' · ')}
                    />
                  )
                })()}
                {flaggedAll.length > 0 && (
                  <CheckItem
                    tone="flag"
                    title={t('riceWizard.flagged', { count: flaggedAll.length })}
                    detail={
                      <>
                        {flaggedAll
                          .slice(0, 4)
                          .map((b) =>
                                `${b.line} · ${formatTime(b.time)} · ${b.label} ${fmt(b.value)} (${limitHint(t, b.range).replace(/^.*?:\s*/, '')})`,
                            )
                          .join(' · ')}
                        . {t('riceWizard.checkedWhenTyped')}
                      </>
                    }
                    action={
                      <button type="button" className="pf-btn pf-btn--sm" onClick={() => document.getElementById('day-sheet')?.scrollIntoView({ behavior: 'smooth' })}>
                        {t('wizard.show')}
                      </button>
                    }
                  />
                )}
                {(() => {
                  const blanks = lines.filter((l) => times.some((time) => done(l.id, time) && params.some((p) => parseValue(rowOf(l.id, time)?.values[p.key]).value === null)))
                  return blanks.length > 0 ? (
                      <CheckItem tone="info" title={t('riceWizard.blanks', { lines: blanks.map((l) => l.code).join(', ') })} detail={t('riceWizard.blanksDetail')} />
                    ) : null
                })()}
              </ul>
            </section>
            )}
            <aside className="pf-wizard-side">
              <SubmitCard
                status={meta?.status ?? null}
                audit={meta?.audit ?? null}
                lang={i18n.language}
                canEdit={canEdit}
                isAdmin={isAdmin}
                body={t('riceWizard.submitBody')}
                outOfLimit={flaggedAll.length}
                flush={autosave.flush}
                onBack={() => setStep(2)}
                onView={() => meta && navigate(`/reports/rice/${meta.id}`)}
                onSubmit={async () => {
                  if (!meta) return
                  const res = await act(() => api.post<RiceReport>(`/rice-reports/${meta.id}/submit`), t('entry.submitted'))
                  if (res) replaceWith(res)
                }}
                onReopen={async () => {
                  if (!meta) return
                  const res = await act(() => api.post<RiceReport>(`/rice-reports/${meta.id}/reopen`), t('entry.reopened'))
                  if (res) {
                    replaceWith(res)
                    setStep(2)
                  }
                }}
                onExcel={async () => {
                  if (meta) await act(() => downloadExcel('RICE', meta.id, date), t('reports.excelReady'))
                }}
                onPdf={async () => {
                  if (meta && masters.data) {
                    const md = masters.data
                    await act(() => downloadPdf('RICE', meta.id, md), t('reports.pdfReady'))
                  }
                }}
              />
            </aside>
          </div>

          <section id="day-sheet" className="pf-card pf-card--pad pf-wizard-card pf-rise-3" aria-labelledby="day-sheet-title">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="day-sheet-title" className="pf-card__title">
                {t('riceWizard.daySheet')}
              </h2>
              <span className="pf-legend-flag">
                <span className="pf-legend-flag__cell">0.00</span> {' '}
                {t('riceWizard.legendFlag')}
              </span>
            </div>
            {lines.map((l) => (
              <RiceSheet key={l.id} line={l} form={current.form[l.id]} times={times} params={params} limits={limits} t={t} onOpen={readOnly || lineLocked(l.id) ? undefined : (time) => openCell(l.id, time)} />
            ))}
            {!readOnly && (
              <p className="pf-muted text-[length:var(--pf-text-sm)]">{t('riceWizard.clickHint')}</p>
            )}
          </section>
        </>
      )}

      <LimitDialog
        open={!!dialog}
        breach={dialog?.breach ?? null}
        context={`${selLine.code} · ${formatTime(selTime)} · ${t('entry.variety').toLowerCase()} ${current.form[selLine.id]?.varietyLabel ?? ''}`}
        scope={dialog && ownLimit(masters.data?.limits ?? [], selLine.id, dialog.breach.key) ? t('wizard.limitFor', { line: selLine.code }) : t('wizard.limitAll')}
        onChange={() => {
          const k = dialog?.breach.key
          setDialog(null)
          if (k) setTimeout(() => document.getElementById(`rice-${k}`)?.focus(), 0)
        }}
        onConfirm={() => {
          const then = dialog?.then
          setDialog(null)
          then?.()
        }}
      />
    </>
  )

  // A reading box for the selected line and time (a plain function, so the inputs keep their focus).
  function reading(k: string, short?: boolean) {
    const p = paramOf.get(k)
    if (!p || !selLine || !selTime) return null
    const range = limits(selLine.id, k)
    const field = (
      <ReadingField
        key={k}
        id={`rice-${k}`}
        label={short ? riceShortLabel(t, p) : riceLabel(t, p)}
        value={rowOf(selLine.id, selTime)?.values[k] ?? ''}
        onChange={(v) => setValue(k, v)}
        unit="%"
        range={range}
        hint={range ? limitHint(t, range, selLine.code, ownLimit(masters.data?.limits ?? [], selLine.id, k)) : ''}
        readOnly={lineReadOnly}
      />
    )
    if (!p.sourced) return field
    return (
      <div key={k} className="pf-reading-cell">
        {field}
        <SourcePicker
          id={`rice-${k}-sources`}
          label={riceLabel(t, p)}
          sources={sourcesOf(masters.data, k)}
          value={sourcesFor(selLine.id, selTime)[k]}
          onChange={(names) => setSources(k, names)}
          readOnly={lineReadOnly}
        />
      </div>
    )
  }
}

function ReadingGroup({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <div className="pf-wizard-section">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="pf-wizard-section__caps">{title}</span>
        {note && (
          <span className="pf-muted text-[length:var(--pf-text-xs)]">{note}</span>
        )}
      </div>
      {children}
    </div>
  )
}

function TimePicker(props: { times: string[]; value: string; done: (time: string) => boolean; onPick: (time: string) => void; onAdd: (time: string) => void
  /** Times that get a small × to remove them from this report. */
  removable: (time: string) => boolean
  onRemove: (time: string) => void
  readOnly: boolean; t: TFunction }) {
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState('')
  // A typed time that is no time of day (44:44, 24:00): the box stays open with what was typed and says why.
  const [bad, setBad] = useState(false)
  return (
    <div className="pf-time-picker" role="radiogroup" aria-label={props.t('riceWizard.readingTime')}>
      {props.times.map((time) => {
        const pick = (
        <button key={time} type="button" role="radio" aria-checked={time === props.value} className="pf-time-picker__btn" data-done={props.done(time) || undefined} onClick={() => props.onPick(time)}>
          {formatTime(time)}
          {props.done(time) && time !== props.value && (
              <Icon.check aria-hidden />
            )}
        </button>
      )
        if (!props.removable(time)) return pick
        return (
          <span
            key={time}
            className="pf-time-picker__extra"
            data-selected={time === props.value || undefined}
          >
            {pick}
            <button
              type="button"
              className="pf-time-picker__remove"
              onClick={() => props.onRemove(time)}
              aria-label={props.t('riceWizard.removeTimeLabel', {
                time: formatTime(time),
              })}
              title={props.t('riceWizard.removeTimeLabel', {
                time: formatTime(time),
              })}
            >
              <Icon.close aria-hidden />
            </button>
          </span>
        )
      })}
      {!props.readOnly &&
        (adding ? (
          <form
            className="flex flex-wrap items-center gap-2"
            // Closes when left empty, but not when moving to the AM / PM switch or the Add button.
            onBlur={(e) =>
              !draft &&
              !e.currentTarget.contains(e.relatedTarget as Node | null) &&
              setAdding(false)
            }
            onSubmit={(e) => {
              e.preventDefault()
              if (!normalizeTime(draft)) {
                setBad(true)
                return
              }
              props.onAdd(draft)
              setDraft('')
              setBad(false)
              setAdding(false)
            }}
          >
            <TimeInput12
              inputClassName="pf-input w-24"
              size="md"
              autoFocus
              ariaLabel={props.t('riceWizard.anotherTime')}
              invalid={bad}
              describedBy={bad ? 'another-time-error' : undefined}
              value={draft} onChange={(v) => {
                setBad(false)
                setDraft(v)
              }} />
            <button type="submit" className="pf-btn">
              {props.t('riceWizard.addTime')}
            </button>
            {bad && (
              <span
                id="another-time-error"
                className="pf-field__error"
                role="alert"
              >
                {props.t('validation.timeRange')}
              </span>
            )}
          </form>
        ) : (
          <button type="button" className="pf-time-picker__btn pf-time-picker__btn--add" onClick={() => setAdding(true)}>
            <Icon.add aria-hidden /> {props.t('riceWizard.anotherTime')}
          </button>
        ))}
    </div>
  )
}

/** One line of the day sheet, laid out like the paper sheet: merged headings, an average row and the yielding. */
function RiceSheet(props: { line: Line; form: LineForm | undefined; times: string[]; params: Param[]; limits: LimitLookup; t: TFunction; onOpen?: (time: string) => void }) {
  const { line, form, params, limits, t } = props
  if (!form) return null
  const rows = props.times.map((time) => form.rows.find((r) => normalizeTime(r.time) === time)).filter((r): r is RowForm => hasValues(r))
  if (rows.length === 0 && parseValue(form.yielding).value === null) return null
  // Top heading row: a merged cell per group (VTA broken, Silky 1st pass …); single readings span both rows.
  const head: ReactNode[] = []
  params.forEach((p, i) => {
    const g = RICE_GROUPS[p.key]
    if (!g) head.push(<th key={p.key} rowSpan={2}>{riceShortLabel(t, p)}</th>)
    else if (RICE_GROUPS[params[i - 1]?.key] !== g) {
      let span = 1
      while (RICE_GROUPS[params[i + span]?.key] === g) span++
      head.push(<th key={g} colSpan={span}>{riceGroupLabel(t, g)}</th>)
    }
  })
  const flagged = rows.reduce((n, r) => n + params.filter((p) => breach(limits(line.id, p.key), parseValue(r.values[p.key]).value)).length, 0)
  const yielding = parseValue(form.yielding).value
  return (
    <div className="pf-day-sheet">
      <div className="pf-day-sheet__head">
        <span className="pf-code">{line.code}</span>
        <strong>{form.varietyLabel || '—'}</strong>
        <span className="pf-muted">
          {t('rice.yielding')} {yielding !== null ? `${fmt(yielding)} %` : '—'}
        </span>
        {flagged > 0 && (
          <span className="pf-chip pf-chip--flag">
            <Icon.flag aria-hidden />
            {t('entry.outOfLimit', { count: flagged })}
          </span>
        )}
      </div>
      <div className="pf-day-sheet__scroll">
        <table className="pf-daytable">
          <thead>
            <tr>
              <th rowSpan={2}>{t('entry.time')}</th>
              {head}
              <th rowSpan={2}>{t('rice.yielding')}</th>
            </tr>
            <tr>
              {params
                .filter((p) => RICE_GROUPS[p.key])
                .map((p) => (
                  <th key={p.key}>{riceShortLabel(t, p)}</th>
                ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.time}>
                <th scope="row">{formatTime(r.time)}</th>
                {params.map((p) => {
                  const v = parseValue(r.values[p.key]).value
                  const flag = breach(limits(line.id, p.key), v)
                  const from = v === null ? undefined : r.sources?.[p.key]
                  return (
                    <td
                      key={p.key}
                      data-flag={flag ? '' : undefined}
                      data-not-mixed={from?.length ? '' : undefined}
                      title={from?.length ? t('sources.cellTip', { names: from.join(', ') }) : undefined}
                      className={props.onOpen ? 'pf-daytable__click' : undefined}
                      onClick={() => props.onOpen?.(normalizeTime(r.time)!)}
                    >
                      {v === null ? '–' : fmt(v)}
                    </td>
                  )
                })}
                <td className="pf-daytable__yield" />
              </tr>
            ))}
            <tr className="pf-daytable__avg">
              <th scope="row">{t('common.average')}</th>
              {params.map((p) => (
                <td key={p.key}>{fmt(average(rows.map((r) => parseValue(r.values[p.key]).value)))}</td>
              ))}
              <td className="pf-daytable__yield">{fmt(yielding)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  )
}
