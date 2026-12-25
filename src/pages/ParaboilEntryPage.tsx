// Paraboil (paddy dryer) analysis, step by step (Figma 2.1 – 2.4): choose the day, add batches one form at a time
// as they come out of the dryer, then review the day-and-night sheet and submit it. Everything is saved as it is typed.
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { TFunction } from 'i18next'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/auth'
import { Icon } from '../components/icons'
import { TimeInput12 } from '../components/TimeInput12'
import { ViewerAlert } from '../components/ReportBits'
import { toast } from '../components/toast'
import { BreachBar, CheckItem, DraftPill, LimitDialog, limitHint, ReadingField, Steps, SubmitCard, type Breach, type Step } from '../components/Wizard'
import { ConfirmDialog, DateStepper, Empty, errorMessage, Field, PageHeader, Skeleton } from '../components/ui'
import { accept, allowTime, checkLabel, FREE_TEXT_CHARS, NUMBERING_CHARS } from '../lib/validation'
import { api, ApiError } from '../lib/api'
import { useAutosave, type BuildResult } from '../lib/autosave'
import { LineTracker } from '../lib/lineSaves'
import { formatDate,
  formatDateTime,
  formatTime, isISODate, normalizeTime, todayISO } from '../lib/dates'
import { useLeaveGuard } from '../lib/hooks'
import { activeUnits, dryerLabel, linesOf, lookupNames, useMasters, type DryerTextKey } from '../lib/masters'
import { downloadExcel, downloadPdf } from '../lib/exports'
import { average, breach, fmt, limitBook, parseValue, type LimitLookup } from '../lib/quality'
import type { Audit, DryerReport, DryerReportRequest, DryerSection, Line, Limit, Masters, Param, ReportStatus } from '../lib/types'

type RowForm = Record<DryerTextKey, string> & { values: Record<string, string> }
type Form = Record<number, RowForm[]>
interface Meta {
  id: number
  status: ReportStatus
  audit: Audit
  outOfLimitCount: number
}

/** The readings of a batch, in the order of the form (batch hours sits with the batch details). */
const READING_KEYS = ['mc', 'broken', 'dd', 'halfBoiled', 'overBoiled', 'cracks', 'adm', 'shade']
/** Averages shown per line on the review. */
const SUMMARY_KEYS = ['mc', 'broken', 'dd', 'adm', 'shade']

const metaOf = (r: DryerReport): Meta => ({ id: r.id, status: r.status, audit: r.audit, outOfLimitCount: r.outOfLimitCount })
const text = (v: number | null | undefined) => (v === null || v === undefined ? '' : fmt(v))

/** "B-12" → "B-13", "0098" → "0099"; anything without a number stays blank. */
export function nextBatchNo(prev: string | undefined): string {
  if (!prev) return ''
  const m = /^(.*?)(\d+)(\D*)$/.exec(prev.trim())
  if (!m) return ''
  const n = String(Number(m[2]) + 1).padStart(m[2].length, '0')
  return `${m[1]}${n}${m[3]}`
}

/** A new batch takes the variety, operator and QC supervisor of the one before and the next batch number. */
export function newRow(line: Pick<Line, 'defaultVariety'>, prev?: RowForm): RowForm {
  return {
    time: '',
    variety: prev?.variety || line.defaultVariety || '',
    batchNo: nextBatchNo(prev?.batchNo),
    dryersNo: '',
    siloNo: '',
    operator: prev?.operator ?? '',
    qcSupervisor: prev?.qcSupervisor ?? '',
    remarks: '',
    values: {},
  }
}

/** Same rule as the server: a batch counts when it has a time, a batch number, a remark or any reading. */
function entered(row: RowForm | undefined): boolean {
  return (
    !!row && !!(row.time.trim() || row.batchNo.trim() || row.remarks.trim() || Object.values(row.values).some((v) => parseValue(v).value !== null)
    ))
}

function toForm(report: DryerReport | null, lines: Line[]): Form {
  const form: Form = {}
  for (const line of lines) {
    const section = report?.sections.find((s) => s.lineId === line.id)
    const rows: RowForm[] = (section?.rows ?? []).map((r) => {
      const values: Record<string, string> = {}
      for (const [k, v] of Object.entries(r.values ?? {})) values[k] = text(v)
      return {
        time: r.time ?? '',
        variety: r.variety ?? '',
        batchNo: r.batchNo ?? '',
        dryersNo: r.dryersNo ?? '',
        siloNo: r.siloNo ?? '',
        operator: r.operator ?? '',
        qcSupervisor: r.qcSupervisor ?? '',
        remarks: r.remarks ?? '',
        values,
      }
    })
    // The form always ends with an empty batch: the "new batch" being filled in.
    form[line.id] = [...rows, newRow(line, rows[rows.length - 1])]
  }
  return form
}

const ownLimit = (limits: Limit[], lineId: number, key: string) => limits.some((l) => l.reportType === 'DRYER' && l.lineId === lineId && l.parameter === key)
const nowHHMM = () => {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export default function ParaboilEntryPage() {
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
  const key = `${unitId}|${date}`
  const stepParam = Number(search.get('step'))

  const lines = useMemo(() => linesOf(masters.data, unitId, 'DRYER'), [masters.data, unitId])
  const params = useMemo(() => masters.data?.dryerParams ?? [], [masters.data])
  const limits = useMemo(() => limitBook(masters.data?.limits ?? [], 'DRYER'), [masters.data])

  // Operators (operator accounts) and QC supervisors (supervisor accounts) who work in this unit.
  const people = useQuery({
    queryKey: ['people', unitId],
    queryFn: ({ signal }) =>
      api.get<{ operators: string[]; supervisors: string[] }>(
        '/masters/people',
        { unitId },
        signal,
      ),
    enabled: unitId !== null,
  })

  const report = useQuery({
    queryKey: ['dryer-report', unitId, date],
    queryFn: ({ signal }) => api.get<DryerReport | null>('/dryer-reports', { unitId, date }, signal),
    enabled: unitId !== null,
    refetchOnWindowFocus: false,
  })

  const [loaded, setLoaded] = useState<{ key: string; form: Form; meta: Meta | null } | null>(null)
  const current = loaded?.key === key ? loaded : null
  const meta = current?.meta ?? null
  const locked = meta?.status === 'SUBMITTED'
  const readOnly = !canEdit || locked
  // Each dryer line is saved and submitted on its own (several QC people can share one report).
  const tracker = useRef(new LineTracker()).current
  const lineLocked = (lineId: number) => tracker.locked(lineId)
  // A submitted report opens on its review; step 1 stays reachable to pick another day or unit.
  const step: Step = stepParam === 1 ? 1 : locked ? 3 : stepParam === 3 ? 3 : 2

  // The version of the report on this screen, updated the moment a save answers (see the rice page).
  const versionRef = useRef<number | null>(null)
  const reloadLatest = () => {
    void report.refetch().then(() => setLoaded(null))
  }
  const checkNumbering = (s: string) => {
    const v = s.trim()
    if (!v) return null
    if (v.length > 20) return t('validation.max', { max: 20 })
    return NUMBERING_CHARS.test(v) && /^[\p{L}\p{N}]/u.test(v) ? null : t('validation.numbering')
  }

  /** Every dryer line of the form as it would be sent (or the first problem that stops a save). */
  const buildSections = (form: Form): DryerSection[] | { error: string } => {
    const sections: DryerSection[] = []
    for (const line of lines) {
      const rows = (form[line.id] ?? []).filter(entered)
      const out: DryerSection['rows'] = []
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i]
        const time = r.time.trim() ? normalizeTime(r.time) : null
        if (r.time.trim() && !time) return { error: t('paraboil.timeInvalid', { line: line.code, row: i + 1 }) }
        const values: Record<string, number | null> = {}
        for (const p of params) {
          const parsed = parseValue(r.values[p.key])
          if (parsed.invalid) return { error: t('validation.fixBatch', { line: line.code, row: i + 1 }) }
          values[p.key] = parsed.value
        }
        const textError = checkLabel(r.variety, t, 30, false) ?? checkNumbering(r.batchNo) ?? checkNumbering(r.dryersNo) ?? checkNumbering(r.siloNo)
          ?? checkLabel(r.operator, t, 100, false) ?? checkLabel(r.qcSupervisor, t, 100, false) ?? (FREE_TEXT_CHARS.test(r.remarks) && r.remarks.length <= 200 ? null : t('validation.remarks'))
        if (textError) return { error: `${line.code} · ${t("paraboil.row", { row: i + 1 })}: ${textError}`,
          }
        const clean = (s: string) => s.trim() || null
        out.push({
          time,
          variety: clean(r.variety),
          batchNo: clean(r.batchNo),
          dryersNo: clean(r.dryersNo),
          siloNo: clean(r.siloNo),
          operator: clean(r.operator),
          qcSupervisor: clean(r.qcSupervisor),
          remarks: clean(r.remarks),
          values,
        })
      }
      sections.push({ lineId: line.id, rows: out })
    }
    return sections
  }

  /** Starts tracking a report as loaded (its lines as the screen would send them, and their versions). */
  const track = (res: DryerReport | null, form: Form) => {
    const built = buildSections(form)
    tracker.load(Array.isArray(built) ? built : [], res?.sections ?? [])
  }

  const build = (): BuildResult<DryerReportRequest> => {
    if (!current || unitId === null) return null
    const built = buildSections(current.form)
    if (!Array.isArray(built)) return built
    const changed = tracker.changed(built)
    if (changed.length === 0) return null
    return { request: { unitId, reportDate: date, sections: changed, version: versionRef.current } }
  }

  const onSaved = (res: DryerReport) => {
    versionRef.current = res.version
    tracker.afterSave(res.sections)
    queryClient.setQueryData(['dryer-report', res.unitId, res.reportDate], res)
    const savedKey = `${res.unitId}|${res.reportDate}`
    setLoaded((prev) => (prev && prev.key === savedKey ? { ...prev, meta: metaOf(res) } : prev))
    void queryClient.invalidateQueries({ queryKey: ['reports'] })
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
  }

  const autosave = useAutosave<DryerReportRequest, DryerReport>({ build, save: (req) => api.put<DryerReport>('/dryer-reports', req), onSaved })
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
    const form = toForm(report.data, lines)
    track(report.data, form)
    setLoaded({ key, form, meta: report.data ? metaOf(report.data) : null })
    reset()
    // track() only reads the lines and masters already listed here
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report.isSuccess, report.data, masters.data, unitId, key, loaded?.key, lines, reset])

  // ---------------------------------------------------------------- batches

  const batchesOf = useCallback((lineId: number) => (current?.form[lineId] ?? []).filter(entered), [current])
  const totalBatches = lines.reduce((n, l) => n + batchesOf(l.id).length, 0)

  const breachesOf = useCallback(
    (lineId: number, row: RowForm | undefined, line?: Line): Breach[] => {
      if (!row) return []
      const out: Breach[] = []
      for (const p of params) {
        const parsed = parseValue(row.values[p.key])
        const range = limits(lineId, p.key)
        const side = parsed.invalid ? null : breach(range, parsed.value)
        if (side && range && parsed.value !== null) out.push({ key: p.key, label: dryerLabel(t, p.key, p.label, line?.defectLabel), value: parsed.value, range, side })
      }
      return out
    },
    [params, limits, t],
  )

  // Selected line and batch (index into the line's rows; the last row is the new batch).
  const [sel, setSel] = useState<{ key: string; lineId: number; index: number } | null>(null)
  useEffect(() => {
    if (current && lines.length && sel?.key !== key) {
      const first = lines[0]
      setSel({ key, lineId: first.id, index: (current.form[first.id]?.length ?? 1) - 1 })
    }
  }, [current, lines, sel?.key, key])
  const selLine = lines.find((l) => l.id === sel?.lineId) ?? lines[0]
  // Another line or batch (Save & add next batch, the line buttons, a batch of the list): back to the top, where its form starts.
  useEffect(() => {
    if (step === 2 && window.scrollY > 0)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    // only when the batch changes, not on every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel?.lineId, sel?.index])
  // A submitted dryer line stays locked while the others of the report can still be recorded.
  const selLocked = !!selLine && lineLocked(selLine.id)
  const lineReadOnly = readOnly || selLocked
  const rows = selLine ? current?.form[selLine.id] ?? [] : []
  const selIndex = Math.min(sel?.index ?? rows.length - 1, Math.max(0, rows.length - 1))
  const row = rows[selIndex]
  const isNew = selIndex === rows.length - 1
  const batchNumber = batchesOf(selLine?.id ?? 0).indexOf(row) + 1 || batchesOf(selLine?.id ?? 0).length + 1

  const update = useCallback(
    (lineId: number, fn: (rows: RowForm[], line: Line) => RowForm[]) => {
      setLoaded((prev) => {
        if (!prev) return prev
        const line = lines.find((l) => l.id === lineId)
        if (!line) return prev
        return { ...prev, form: { ...prev.form, [lineId]: fn(prev.form[lineId] ?? [], line) } }
      })
      touch()
    },
    [lines, touch],
  )
  const setField = (field: DryerTextKey, value: string) => selLine && update(selLine.id, (rs) => rs.map((r, i) => (i === selIndex ? { ...r, [field]: value } : r)))
  const setValue = (paramKey: string, value: string) => selLine && update(selLine.id, (rs) => rs.map((r, i) => (i === selIndex ? { ...r, values: { ...r.values, [paramKey]: value } } : r)))
  const clearBatch = () =>
    selLine &&
    update(selLine.id, (rs, line) => {
      const before = rs.slice(0, selIndex).filter(entered)
      return rs.map((r, i) => (i === selIndex ? newRow(line, before[before.length - 1]) : r))
    })
  const selectLine = (lineId: number) => setSel({ key, lineId, index: (current?.form[lineId]?.length ?? 1) - 1 })

  /** After a batch is saved: make sure the line ends with an empty batch and select it. */
  const startNewBatch = (lineId: number) => {
    setLoaded((prev) => {
      if (!prev) return prev
      const line = lines.find((l) => l.id === lineId)
      const rs = prev.form[lineId] ?? []
      if (!line || !entered(rs[rs.length - 1])) return prev
      return { ...prev, form: { ...prev.form, [lineId]: [...rs, newRow(line, rs[rs.length - 1])] } }
    })
    setSel({ key, lineId, index: Number.MAX_SAFE_INTEGER })
  }

  // ---------------------------------------------------------------- saving a batch, with the limit check

  const confirmed = useRef(new Set<string>())
  const [dialog, setDialog] = useState<{ breach: Breach; then: () => void } | null>(null)

  async function saveBatch(addNext: boolean) {
    if (!selLine || !row) return
    const id = `${selLine.id}|${selIndex}`
    const pending = breachesOf(selLine.id, row, selLine).find((b) => !confirmed.current.has(`${id}|${b.key}|${b.value}`))
    if (pending) {
      setDialog({
        breach: pending,
        then: () => {
          confirmed.current.add(`${id}|${pending.key}|${pending.value}`)
          void saveBatch(addNext)
        },
      })
      return
    }
    // Something on the form cannot be saved (e.g. the time 44:44): say what, instead of a bare "Not saved".
    const built = current ? buildSections(current.form) : null
    if (built && !Array.isArray(built)) {
      toast.error(built.error)
      if (row.time.trim() && !normalizeTime(row.time))
        document.getElementById('pb-time')?.focus()
      return
    }
    const ok = await autosave.flush()
    if (!ok) return toast.error(t('entry.saveFailed'))
    toast.ok(t('paraboilWizard.batchSaved', { line: selLine.code, batch: row.batchNo || batchNumber }))
    if (addNext || isNew) startNewBatch(selLine.id)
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
  const setStep = (s: Step) => void go({ step: s === 2 ? null : String(s), date, ...(unitId ? { unit: String(unitId) } : {}) })
  const openBatch = (lineId: number, index: number) => {
    setSel({ key, lineId, index })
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
  const replaceWith = (res: DryerReport) => {
    versionRef.current = res.version
    queryClient.setQueryData(['dryer-report', res.unitId, res.reportDate], res)
    const form = toForm(res, lines)
    track(res, form)
    setLoaded({ key, form, meta: metaOf(res) })
    reset()
    void queryClient.invalidateQueries({ queryKey: ['reports'] })
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
  }
  const [deleting, setDeleting] = useState(false)
  async function deleteDraft() {
    if (!meta) return
    const ok = await act(() => api.del(`/dryer-reports/${meta.id}`).then(() => true), t('entry.deleted'))
    setDeleting(false)
    if (ok) {
      queryClient.setQueryData(['dryer-report', unitId, date], null)
      versionRef.current = null
      // Someone limited to some dryer lines clears only theirs; the rest of the report may still be there.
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
  const firstCode = lines[0]?.code ?? ''
  const lastCode = lines[lines.length - 1]?.code ?? ''
  const linesWithBatches = lines.filter((l) => batchesOf(l.id).length > 0)
  const flaggedAll = current ? lines.flatMap((l) => batchesOf(l.id).flatMap((r) => breachesOf(l.id, r, l).map((b) => ({ ...b, line: l.code, batch: r.batchNo })))) : []

  const header = (
    <PageHeader
      eyebrow={`${t('nav.paraboil')} · ${unit?.name ?? ''}`}
      title={step === 1 ? t('paraboilWizard.chooseTitle') : step === 2 ? t('paraboilWizard.pageEnter') : t('riceWizard.reviewTitle')}
      description={
        step === 3
          ? t('paraboilWizard.reviewSubtitle', { date: longDate, count: totalBatches })
          : lines.length
            ? t('paraboilWizard.subtitle', { date: longDate, first: firstCode, last: lastCode })
            : t('paraboilWizard.subtitleNoLines', { date: longDate })
      }
      actions={<DraftPill status={meta?.status ?? null} save={autosave.state} extra={totalBatches > 0 && meta?.status === 'DRAFT' && step === 2 ? t('paraboilWizard.savedToday', { count: totalBatches }) : undefined} />}
    />
  )

  const steps = (
    <Steps
      current={step}
      complete={locked && step === 3}
      onGo={locked ? (s) => s === 1 && setStep(1) : setStep}
      steps={[
        {
          title: t('paraboilWizard.chooseTitle'),
          detail: step === 1 ? t('paraboilWizard.chooseDetail') : `${shortDate} · ${unit?.name ?? ''}`,
          action:
            step !== 1 ? (
              <button type="button" className="pf-steps__change" onClick={() => setStep(1)}>
                {t('wizard.change')}
              </button>
            ) : undefined,
        },
        {
          title: t('paraboilWizard.addTitle'),
          detail: step > 2 ? t('paraboilWizard.onLines', { count: totalBatches, lines: linesWithBatches.length }) : t('paraboilWizard.addDetail'),
        },
        { title: t('riceWizard.reviewTitle'), detail: locked
            ? meta?.audit.submittedBy
              ? t('wizard.submittedDetail', {
                  name: meta.audit.submittedBy,
                  time: formatDateTime(meta.audit.submittedAt, i18n.language),
                })
              : t('wizard.submittedLocked')
            : t('paraboilWizard.reviewDetail') },
      ]}
    />
  )

  // Step 1 (unit, day, shift); also shown above the "no lines" message so another unit can be picked.
  const chooseCard = (
      <section className="pf-card pf-card--pad pf-wizard-card pf-rise-2" aria-labelledby="choose-title">
        <h2 id="choose-title" className="pf-card__title">
          {t('paraboilWizard.chooseCard')}
        </h2>
        <p className="pf-muted text-[length:var(--pf-text-sm)]">{t('paraboilWizard.chooseHelp')}</p>
        <div className="flex flex-wrap items-end gap-4">
          {units.length > 1 && (
            <Field label={t('common.unit')} htmlFor="pb-unit">
              <select id="pb-unit" className="pf-select w-40" value={unitId ?? ''} onChange={(e) => void go({ unit: e.target.value, step: '1' })}>
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <DateStepper label={t('common.date')} value={date} onChange={(d) => void go({ date: d, step: '1' })} />
        </div>
        <div className="pf-alert pf-alert--info">
          <Icon.info aria-hidden />
          <div className="pf-alert__body">
            {meta?.status === 'SUBMITTED'
              ? t('riceWizard.existingSubmitted')
              : meta
                ? t('paraboilWizard.existingDraft', { count: totalBatches })
                : t('paraboilWizard.existingNone')}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="pf-btn pf-btn--primary pf-btn--lg" disabled={lines.length === 0} onClick={() => setStep(locked ? 3 : 2)}>
            {locked ? t('riceWizard.reviewTitle') : t('paraboilWizard.addTitle')}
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

  // A unit without dryer lines: say so (instead of waiting for a line that never comes); step 1 can pick another unit.
  if (current && lines.length === 0)
    return (
      <>
        {header}
        {steps}
        {chooseCard}
        <div className="pf-card">
          <Empty icon={Icon.lists} title={t('entry.noDryerLines', { unit: unit?.name ?? '' })} text={t('entry.noLinesHelp')} />
        </div>
      </>
    )

  if (!current || !selLine || !row)
    return (
      <>
        {header}
        {steps}
        <Skeleton style={{ height: '36rem', borderRadius: 'var(--pf-radius-card)' }} />
      </>
    )

  const md = masters.data as Masters
  const last = batchesOf(selLine.id).filter((r) => r !== row).slice(-1)[0]
  const withCurrent = (names: string[], currentValue: string) => [...new Set([...(currentValue ? [currentValue] : []), ...names]),
  ]
  const options = (kind: 'VARIETY', currentValue: string) =>
    withCurrent(lookupNames(md, kind), currentValue)
  const operators = people.data?.operators ?? []
  const supervisors = people.data?.supervisors ?? []
  const paramByKey = new Map(params.map((p) => [p.key, p]))

  return (
    <>
      {header}
      {steps}
      {!canEdit && <ViewerAlert />}

      {step === 1 && chooseCard}

      {step === 2 && (
        <div className="pf-wizard-grid">
          <section className="pf-card pf-card--pad pf-wizard-card pf-rise-2" aria-labelledby="batch-title">
            <div className="flex items-center justify-between gap-3">
              <h2 id="batch-title" className="pf-card__title">
                {isNew ? t('paraboilWizard.newBatch') : t('paraboilWizard.editBatch', { n: batchNumber })}
              </h2>
              <span className="pf-chip pf-chip--lg">{t('paraboilWizard.batchOfToday', { line: selLine.code, n: batchNumber })}</span>
            </div>
            <div className="pf-alert pf-alert--ok pf-alert--soft">
              <Icon.info aria-hidden />
              <div className="pf-alert__body">{t('paraboilWizard.intro')}</div>
            </div>

            <div className="pf-wizard-section">
              <span className="pf-wizard-section__label">{t('paraboilWizard.dryerLine')}</span>
              <div className="pf-line-picker" role="radiogroup" aria-label={t('paraboilWizard.dryerLine')}>
                {lines.map((l) => (
                  <button key={l.id} type="button" role="radio" aria-checked={l.id === selLine.id} className="pf-line-picker__btn" data-stack onClick={() => selectLine(l.id)}>
                    <span className="pf-line-picker__code">
                      {l.code} {' '}
                      {lineLocked(l.id) && (
                        <Icon.lock aria-label={t('lineState.submitted')} width={14} height={14} />
                      )}
                    </span>
                    <span className="pf-line-picker__sub">
                      {l.processLabel ? `${l.processLabel.replace(/\s+process$/i, '')} · `
                        : ''}
                      {t('paraboilWizard.today', { count: batchesOf(l.id).length })}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {selLocked && (
              <div className="pf-alert" role="status">
                <Icon.lock aria-hidden />
                <div className="pf-alert__body">{t('lineState.lockedNote', { line: selLine.code, name: tracker.state(selLine.id)?.submittedBy ?? '' })}</div>
              </div>
            )}

            <div className="pf-wizard-section">
              <span className="pf-wizard-section__caps">{t('paraboilWizard.details')}</span>
              <div className="pf-reading-grid">
                <TextBox id="pb-time"
                  time
                  label={t('cols.time')} value={row.time} placeholder="hh:mm" readOnly={lineReadOnly} allowed={allowTime} maxLength={5} inputMode="numeric" refusedHint={t('validation.timeTyping')}
                  error={
                    row.time.trim() && !normalizeTime(row.time)
                      ? t('validation.timeRange')
                      : null
                  }
                  onChange={(v) => setField('time', v)}>
                  {!lineReadOnly && (
                    <button type="button" className="pf-hint-link" onClick={() => setField('time', nowHHMM())}>
                      {t('paraboilWizard.now', { time: formatTime(nowHHMM()) })}
                    </button>
                  )}
                </TextBox>
                <TextBox id="pb-batch" label={t('cols.batchNo')} value={row.batchNo} placeholder={nextBatchNo(last?.batchNo) || ''} readOnly={lineReadOnly} allowed={NUMBERING_CHARS} maxLength={20} refusedHint={t('validation.numbering')} onChange={(v) => setField('batchNo', v)}>
                  {last?.batchNo && (
                    <button type="button" className="pf-hint-link" disabled={lineReadOnly} onClick={() => setField('batchNo', nextBatchNo(last.batchNo))}>
                      {t('paraboilWizard.nextAfter', { batch: last.batchNo })}
                    </button>
                  )}
                </TextBox>
                <SelectBox id="pb-variety" label={t('cols.variety')} value={row.variety} options={options('VARIETY', row.variety)} readOnly={lineReadOnly} onChange={(v) => setField('variety', v)} t={t} hint={last?.variety ? t('paraboilWizard.lastBatch', { value: last.variety }) : undefined} />
                <TextBox id="pb-dryers" label={t('cols.dryersNo')} value={row.dryersNo} placeholder={t('paraboilWizard.eg', { value: '4' })} readOnly={lineReadOnly} allowed={NUMBERING_CHARS} maxLength={20} refusedHint={t('validation.numbering')} onChange={(v) => setField('dryersNo', v)} />
                <TextBox id="pb-silo" label={t('cols.siloNo')} value={row.siloNo} placeholder={t('paraboilWizard.eg', { value: '1' })} readOnly={lineReadOnly} allowed={NUMBERING_CHARS} maxLength={20} refusedHint={t('validation.numbering')} onChange={(v) => setField('siloNo', v)} />
                {paramByKey.get('batchHours') && (
                  <ReadingField id="pb-batchHours" label={dryerLabel(t, 'batchHours', 'Batch hours')} value={row.values.batchHours ?? ''} onChange={(v) => setValue('batchHours', v)} unit={t('paraboilWizard.hrs')} range={limits(selLine.id, 'batchHours')} readOnly={lineReadOnly} />
                )}
                <SelectBox id="pb-operator" label={t('cols.operator')} value={row.operator} options={withCurrent(operators, row.operator)} readOnly={lineReadOnly} onChange={(v) => setField('operator', v)} t={t} hint={
                    people.isSuccess && operators.length === 0
                      ? t('paraboilWizard.noOperators')
                      :last?.operator ? t('paraboilWizard.lastBatch', { value: last.operator }) : undefined} />
                <SelectBox id="pb-qc" label={t('cols.qcSupervisor')} value={row.qcSupervisor} options={withCurrent(supervisors, row.qcSupervisor)} readOnly={lineReadOnly} onChange={(v) => setField('qcSupervisor', v)} t={t} hint={
                    people.isSuccess && supervisors.length === 0
                      ? t('paraboilWizard.noSupervisors')
                      :last?.qcSupervisor ? t('paraboilWizard.lastBatch', { value: last.qcSupervisor }) : undefined} />
              </div>
            </div>

            <div className="pf-wizard-section">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="pf-wizard-section__caps">{t('paraboilWizard.readings')}</span>
                <span className="pf-muted text-[length:var(--pf-text-xs)]">{t('paraboilWizard.readingsNote')}</span>
              </div>
              <div className="pf-reading-grid">
                {READING_KEYS.filter((k) => paramByKey.has(k)).map((k) => {
                  const p = paramByKey.get(k)!
                  const range = limits(selLine.id, k)
                  return (
                    <ReadingField
                      key={k}
                      id={`pb-${k}`}
                      label={dryerLabel(t, k, p.label, selLine.defectLabel)}
                      value={row.values[k] ?? ''}
                      onChange={(v) => setValue(k, v)}
                      unit="%"
                      range={range}
                      hint={limitHint(t, range, selLine.code, ownLimit(md.limits, selLine.id, k))}
                      readOnly={lineReadOnly}
                    />
                  )
                })}
              </div>
            </div>

            <div className="pf-field">
              <label className="pf-field__label" htmlFor="pb-remarks">
                {t('cols.remarks')}{' '}
                <span className="pf-muted font-normal">({t('paraboilWizard.optional')})</span>
              </label>
              <textarea id="pb-remarks" className="pf-textarea pf-textarea--lg" rows={3} placeholder={t('paraboilWizard.remarksHint')} value={row.remarks} readOnly={lineReadOnly} maxLength={200} onChange={(e) => setField('remarks', accept(e.target.value, row.remarks, FREE_TEXT_CHARS))} />
            </div>

            <BreachBar items={breachesOf(selLine.id, row, selLine)} />

            {!lineReadOnly && (
              <div className="pf-wizard-actions">
                <button type="button" className="pf-btn pf-btn--ghost pf-btn--lg" onClick={clearBatch} disabled={!entered(row)}>
                  {t('wizard.clear')}
                </button>
                {!entered(row) && (
                  <span className="pf-muted text-[length:var(--pf-text-sm)]">{t('paraboilWizard.fillIn')}</span>
                )}
                <span className="flex-1" />
                <button type="button" className="pf-btn pf-btn--lg" onClick={() => void saveBatch(false)} disabled={!entered(row)}>
                  {t('paraboilWizard.saveBatch')}
                </button>
                <button type="button" className="pf-btn pf-btn--primary pf-btn--lg" onClick={() => void saveBatch(true)} disabled={!entered(row)}>
                  {t('paraboilWizard.saveNext')}
                  <Icon.forward aria-hidden />
                </button>
              </div>
            )}
          </section>

          <aside className="pf-wizard-side">
            <section className="pf-card pf-card--pad pf-rise-2" aria-labelledby="today-line">
              <h2 id="today-line" className="pf-card__title">
                {t('paraboilWizard.todayOn', { line: selLine.code })}
              </h2>
              <ul className="pf-batch-list">
                {rows.map((r, i) => {
                  if (!entered(r) && i !== selIndex) return null
                  const n = batchesOf(selLine.id).indexOf(r) + 1 || batchNumber
                  const flags = breachesOf(selLine.id, r, selLine)
                  const isSel = i === selIndex
                  return (
                    <li key={i} className="pf-batch-list__item" data-state={isSel ? 'current' : flags.length ? 'flag' : 'done'}>
                      <span className="pf-batch-list__icon" aria-hidden>
                        {isSel ? (
                          n
                        ) : flags.length ? (
                          <Icon.flag />
                        ) : (
                          <Icon.check />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <strong>
                          #{n}
                          {r.time ? ` · ${formatTime(r.time)}` : ''}
                          {r.batchNo ? ` · ${t("paraboilWizard.batch", { batch: r.batchNo })}`
                            : ''}
                          {!entered(r) && !r.time ? ` · ${t('paraboilWizard.nextBatch')}`
                            : ''}
                        </strong>
                        <small>
                          {isSel && !entered(r)
                            ? t('paraboilWizard.formLeft')
                            : isSel
                              ? t('paraboilWizard.beingEntered')
                              : `${['mc', 'broken', 'dd']
                                  .filter(
                                    (k) =>
                                      parseValue(r.values[k]).value !== null,
                                  )
                                  .map(
                                    (k) =>
                                      `${dryerLabel(t, k, k)} ${fmt(parseValue(r.values[k]).value, 1)}`,
                                  )
                                  .join(
                                    " · ",
                                  )} · ${flags.length ? t("entry.outOfLimit", { count: flags.length }) : t("dashboard.allGood").toLowerCase()}`}
                        </small>
                      </span>
                      {!isSel && (
                        <button type="button" className="pf-btn pf-btn--sm" onClick={() => setSel({ key, lineId: selLine.id, index: i })}>
                          <Icon.edit aria-hidden />
                          {lineReadOnly ? t('common.view') : t('paraboilWizard.edit')}
                        </button>
                      )}
                    </li>
                  )
                })}
              </ul>
            </section>

            <section className="pf-card pf-card--pad pf-rise-3" aria-labelledby="all-lines">
              <h2 id="all-lines" className="pf-card__title">
                {t('paraboilWizard.allLines')}
              </h2>
              <ul className="pf-line-status">
                {lines.map((l) => {
                  const n = batchesOf(l.id).length
                  const out = batchesOf(l.id).reduce((s, r) => s + breachesOf(l.id, r, l).length, 0)
                  return (
                    <li key={l.id}>
                      <button type="button" className="pf-line-status__item" onClick={() => selectLine(l.id)}>
                        <span className="pf-code">{l.code}</span>
                        <span className="flex-1">{n ? t('paraboilWizard.batchesSaved', { count: n }) : t('paraboilWizard.noBatches')}</span>
                        {n > 0 && (out > 0 ? (
                            <span className="pf-chip pf-chip--flag">{t('entry.outOfLimit', { count: out })}</span>
                          ) : (
                            <span className="pf-chip pf-chip--ok">{t('dashboard.allGood')}</span>
                          ))}
                      </button>
                    </li>
                  )
                })}
              </ul>
            </section>

            <section className="pf-card pf-card--pad pf-rise-3" aria-labelledby="after-last">
              <h2 id="after-last" className="pf-card__title">
                {t('paraboilWizard.afterTitle')}
              </h2>
              <p className="pf-muted text-[length:var(--pf-text-sm)]">{t('paraboilWizard.afterBody')}</p>
              <button type="button" className="pf-btn pf-btn--lg pf-btn--block" onClick={() => setStep(3)} disabled={totalBatches === 0}>
                {t('riceWizard.reviewTitle')}
                <Icon.forward aria-hidden />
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
                  tone={linesWithBatches.length === lines.length ? 'ok' : 'todo'}
                  title={linesWithBatches.length === lines.length ? t('paraboilWizard.allLinesIn', { count: lines.length }) : t('paraboilWizard.someLinesIn', { done: linesWithBatches.length, total: lines.length })}
                  detail={`${lines.map((l) => `${l.code} ${batchesOf(l.id).length}`).join(' · ')} = ${t('paraboil.batches', { count: totalBatches })}`}
                />
                {(() => {
                  const all = lines.flatMap((l) => batchesOf(l.id))
                  const missing = all.filter((r) => !r.operator.trim() || !r.qcSupervisor.trim()).length
                  const ops = [...new Set(all.map((r) => r.operator.trim()).filter(Boolean))]
                  const qcs = [...new Set(all.map((r) => r.qcSupervisor.trim()).filter(Boolean))]
                  return (
                    <CheckItem
                      tone={missing === 0 ? 'ok' : 'todo'}
                      title={missing === 0 ? t('paraboilWizard.namesSet') : t('paraboilWizard.namesMissing', { count: missing })}
                      detail={`${ops.slice(0, 3).join(', ')}${ops.length > 3 ? ` ${t('paraboilWizard.andMore', { count: ops.length - 3 })}` : ''}${qcs.length ? ` · ${qcs.join(', ')}` : ''}`}
                      />
                    )
                  })()}
                {flaggedAll.length > 0 && (
                    <CheckItem
                      tone="flag"
                      title={t("riceWizard.flagged", {
                        count: flaggedAll.length,
                      })}
                      detail={
                        <>
                          {flaggedAll
                            .slice(0, 4)
                            .map(
                              (b) =>
                                `${b.line} · ${t('cols.batchNo').toLowerCase()} ${b.batch || '—'} · ${b.label} ${fmt(b.value)} (${limitHint(t, b.range).replace(/^.*?:\s*/, '')})`,
                            )
                            .join(" · ")}
                        . {t('riceWizard.checkedWhenTyped')}
                        </>
                      }
                      action={
                        <button
                          type="button"
                          className="pf-btn pf-btn--sm"
                          onClick={() =>
                            document
                              .getElementById("night-sheet")
                              ?.scrollIntoView({ behavior: "smooth" })
                          }
                        >
                        {t('wizard.show')}
                        </button>
                      }
                    />
                  )}
                  {(() => {
                    const blank = lines
                      .flatMap((l) => batchesOf(l.id))
                      .filter(
                        (r) => parseValue(r.values.halfBoiled).value === null,
                      ).length
                    return blank > 0 ? (
                      <CheckItem
                        tone="info"
                        title={t("paraboilWizard.halfBlank", { count: blank })}
                        detail={t("paraboilWizard.halfBlankDetail")}
                      />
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
                body={t('paraboilWizard.submitBody')}
                outOfLimit={flaggedAll.length}
                flush={autosave.flush}
                onBack={() => setStep(2)}
                onView={() => meta && navigate(`/reports/paraboil/${meta.id}`)}
                onSubmit={async () => {
                  if (!meta) return
                  const res = await act(
                    () =>
                      api.post<DryerReport>(`/dryer-reports/${meta.id}/submit`),
                    t("entry.submitted"),
                  )
                  if (res) replaceWith(res)
                }}
                onReopen={async () => {
                  if (!meta) return
                  const res = await act(
                    () =>
                      api.post<DryerReport>(`/dryer-reports/${meta.id}/reopen`),
                    t("entry.reopened"),
                  )
                  if (res) {
                    replaceWith(res)
                    setStep(2)
                  }
                }}
                onExcel={async () => {
                  if (meta)
                    await act(
                      () => downloadExcel("DRYER", meta.id, date),
                      t("reports.excelReady"),
                    )
                }}
                onPdf={async () => {
                  if (meta)
                    await act(
                      () => downloadPdf("DRYER", meta.id, md),
                      t("reports.pdfReady"),
                    )
                }}
              />
            </aside>
          </div>

          <NightSheet
            lines={lines}
            batchesOf={batchesOf}
            params={params}
            limits={limits}
            t={t}
            onPreview={meta ? () => navigate(`/reports/paraboil/${meta.id}`) : undefined}
            onOpen={readOnly ? undefined : (lineId, r) => lineLocked(lineId) ? undefined : openBatch(lineId, (current.form[lineId] ?? []).indexOf(r))}
          />
        </>
      )}

      <LimitDialog
        open={!!dialog}
        breach={dialog?.breach ?? null}
        context={[selLine.code, row.batchNo && `${t('cols.batchNo').toLowerCase()} ${row.batchNo}`,
          row.time.trim() && formatTime(row.time), row.variety && `${t('cols.variety').toLowerCase()} ${row.variety}`,
        ].filter(Boolean).join(' · ')}
        scope={dialog && ownLimit(md.limits, selLine.id, dialog.breach.key) ? t('wizard.limitFor', { line: selLine.code }) : t('wizard.limitAll')}
        onChange={() => {
          const k = dialog?.breach.key
          setDialog(null)
          if (k) setTimeout(() => document.getElementById(`pb-${k}`)?.focus(), 0)
        }}
        onConfirm={() => {
          const then = dialog?.then
          setDialog(null)
          then?.()
        }}
      />
    </>
  )
}

/** A short text box that refuses characters the field does not take (`allowed`) and explains why for a moment. */
function TextBox(props: {
  id: string
  label: string
  value: string
  placeholder?: string
  readOnly: boolean
  onChange: (v: string) => void
  onBlur?: () => void
  children?: ReactNode
  allowed: RegExp | ((s: string) => boolean)
  maxLength: number
  refusedHint: string
  inputMode?: 'text' | 'numeric'
  /** A problem with the whole value (e.g. 44:44 is no time), shown once the person has left the box. */
  error?: string | null
  /** A time: shown and typed in 12-hour form with an AM / PM switch; the value stays 24-hour. */
  time?: boolean
}) {
  const [refused, setRefused] = useState(false)
  const [focused, setFocused] = useState(false)
  const shownError = !focused && !refused && props.error ? props.error : null
  useEffect(() => {
    if (!refused) return
    const id = window.setTimeout(() => setRefused(false), 2500)
    return () => window.clearTimeout(id)
  }, [refused])
  return (
    <div className="pf-reading-box" data-state={refused || shownError ? 'invalid' : undefined}>
      <label className="pf-reading-box__label" htmlFor={props.id}>
        {props.label}
      </label>
      <div className="pf-reading-box__control">
        {props.time ? (
          <TimeInput12
          id={props.id}
            inputClassName="pf-reading-box__input"
          value={props.value}
          readOnly={props.readOnly}
            invalid={refused || !!shownError}
            describedBy={`${props.id}-hint`}
            onChange={(v) => {
              setRefused(false)
              props.onChange(v)
            }}
            onRefused={() => setRefused(true)}
            onFocus={() => setFocused(true)}
            onBlur={() => {
              setFocused(false)
              props.onBlur?.()
            }}
          />
        ) : (
        <input
          id={props.id}
          className="pf-reading-box__input"
          autoComplete="off"
          inputMode={props.inputMode}
          maxLength={props.maxLength}
          placeholder={props.placeholder}
          value={props.value}
          readOnly={props.readOnly}
          aria-invalid={refused || shownError ? true : undefined}
            aria-describedby={`${props.id}-hint`}
          onChange={(e) => {
            const next = e.target.value
            const ok = typeof props.allowed === 'function' ? props.allowed(next) : props.allowed.test(next)
            setRefused(!ok)
            if (ok) props.onChange(next)
          }}
            onFocus={() => setFocused(true)}
          onBlur={() => {
              setFocused(false)
              props.onBlur?.()
            }}
        />
        )}
      </div>
      <span
        id={`${props.id}-hint`}
        className="pf-reading-box__hint"
        role={shownError ? 'alert' : undefined}
      >{refused ? props.refusedHint : (shownError ?? props.children)}</span>
    </div>
  )
}

function SelectBox(props: { id: string; label: string; value: string; options: string[]; readOnly: boolean; onChange: (v: string) => void; hint?: string; t: TFunction }) {
  return (
    <div className="pf-reading-box">
      <label className="pf-reading-box__label" htmlFor={props.id}>
        {props.label}
      </label>
      <select id={props.id} className="pf-select pf-select--lg" value={props.value} disabled={props.readOnly} onChange={(e) => props.onChange(e.target.value)}>
        <option value="">{props.t('wizard.select')}</option>
        {props.options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
      <span className="pf-reading-box__hint pf-reading-box__hint--info">{props.hint}</span>
    </div>
  )
}

/** Review: averages per line, each line opening onto its batches laid out like the paper sheet. */
function NightSheet(props: {
  lines: Line[]
  batchesOf: (lineId: number) => RowForm[]
  params: Param[]
  limits: LimitLookup
  t: TFunction
  onPreview?: () => void
  onOpen?: (lineId: number, row: RowForm) => void
}) {
  const { lines, batchesOf, params, limits, t } = props
  const [open, setOpen] = useState<number | null>(() => lines.find((l) => batchesOf(l.id).some((r) => params.some((p) => breach(limits(l.id, p.key), parseValue(r.values[p.key]).value))))?.id ?? lines[0]?.id ?? null)
  const columns: Array<{ key: string; kind: 'text' | 'number' }> = [
    { key: 'time', kind: 'text' },
    { key: 'variety', kind: 'text' },
    { key: 'mc', kind: 'number' },
    { key: 'batchNo', kind: 'text' },
    { key: 'dryersNo', kind: 'text' },
    { key: 'broken', kind: 'number' },
    { key: 'dd', kind: 'number' },
    { key: 'halfBoiled', kind: 'number' },
    { key: 'overBoiled', kind: 'number' },
    { key: 'cracks', kind: 'number' },
    { key: 'batchHours', kind: 'number' },
    { key: 'siloNo', kind: 'text' },
    { key: 'operator', kind: 'text' },
    { key: 'qcSupervisor', kind: 'text' },
    { key: 'remarks', kind: 'text' },
    { key: 'adm', kind: 'number' },
    { key: 'shade', kind: 'number' },
  ]
  const label = (key: string, line?: Line) => (columns.find((c) => c.key === key)?.kind === 'number' ? dryerLabel(t, key, params.find((p) => p.key === key)?.label ?? key, line?.defectLabel) : t(`cols.${key}` as 'cols.time'))
  return (
    <section id="night-sheet" className="pf-card pf-wizard-card pf-night-sheet pf-rise-3" aria-labelledby="night-title">
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 pt-6">
        <h2 id="night-title" className="pf-card__title">
          {t('paraboilWizard.sheetTitle')}
        </h2>
        {props.onPreview && (
          <button type="button" className="pf-btn" onClick={props.onPreview}>
            <Icon.show aria-hidden />
            {t('paraboilWizard.preview')}
          </button>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="pf-table pf-table--lines">
          <thead>
            <tr>
              <th scope="col">{t('reports.line')}</th>
              <th scope="col" className="pf-table__num">
                {t('reports.colBatches')}
              </th>
              {SUMMARY_KEYS.map((k) => (
                <th key={k} scope="col" className="pf-table__num">
                  {label(k)}
                </th>
              ))}
              <th scope="col">{t('reports.colFlags')}</th>
              <th scope="col">
                <span className="pf-sr-only">{t('common.actions')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => {
              const rows = batchesOf(l.id)
              const out = rows.reduce((n, r) => n + params.filter((p) => breach(limits(l.id, p.key), parseValue(r.values[p.key]).value)).length, 0)
              const isOpen = open === l.id && rows.length > 0
              return (
                <Fragment key={l.id}>
                  <tr data-open={isOpen || undefined}>
                    <td>
                      <span className="inline-flex items-center gap-3">
                        <span className="pf-code">{l.code}</span>
                        {l.processLabel}
                      </span>
                    </td>
                    <td className="pf-table__num">{rows.length}</td>
                    {SUMMARY_KEYS.map((k) => (
                      <td key={k} className="pf-table__num">
                        {fmt(average(rows.map((r) => parseValue(r.values[k]).value)))}
                      </td>
                    ))}
                    <td>{rows.length > 0 && (out > 0 ? (
                          <span className="pf-chip pf-chip--flag"><Icon.flag aria-hidden />{t('entry.outOfLimit', { count: out })}</span>
                        ) : (
                          <span className="pf-chip pf-chip--ok">{t('dashboard.allGood')}</span>
                        ))}</td>
                    <td className="pf-table__actions">
                      {rows.length > 0 && (
                        <button type="button" className="pf-btn" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : l.id)}>
                          {isOpen ? t('paraboilWizard.hideBatches') : t('paraboilWizard.showBatches')}
                        </button>
                      )}
                    </td>
                  </tr>
                  {isOpen && (
                    <tr className="pf-table__detail">
                      <td colSpan={SUMMARY_KEYS.length + 4}>
                        <div className="overflow-x-auto">
                          <table className="pf-daytable pf-daytable--batches">
                            <thead>
                              <tr>
                                <th>{t('cols.sno')}</th>
                                {columns.map((c) => (
                                  <th key={c.key}>{label(c.key, l)}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {rows.map((r, i) => (
                                <tr key={i} data-href={props.onOpen ? '' : undefined} onClick={() => props.onOpen?.(l.id, r)}>
                                  <td>{i + 1}</td>
                                  {columns.map((c) => {
                                    if (c.kind === 'text') {
                                      const v = c.key === 'time' ? formatTime(r.time) : r[c.key as DryerTextKey]
                                      return <td key={c.key}>{v || '–'}</td>
                                    }
                                    const v = parseValue(r.values[c.key]).value
                                    return (
                                      <td key={c.key} data-flag={breach(limits(l.id, c.key), v) ? '' : undefined}>
                                        {v === null ? '–' : fmt(v, c.key === 'batchHours' ? 2 : 1)}
                                      </td>
                                    )
                                  })}
                                </tr>
                              ))}
                              <tr className="pf-daytable__avg">
                                <th>{t('paraboilWizard.avg')}</th>
                                {columns.map((c) => (
                                  <td key={c.key}>{c.kind === 'number' && params.find((p) => p.key === c.key)?.averaged !== false ? fmt(average(rows.map((r) => parseValue(r.values[c.key]).value))) : ''}</td>
                                ))}
                              </tr>
                            </tbody>
                          </table>
                        </div>
                        {props.onOpen && (
                          <p className="pf-muted mt-2 text-[length:var(--pf-text-sm)]">{t('paraboilWizard.clickHint')}</p>
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}
