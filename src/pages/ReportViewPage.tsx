import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { TFunction } from 'i18next'
import { Fragment, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../auth/auth'
import { Icon } from '../components/icons'
import { toast } from '../components/toast'
import { ConfirmDialog, Empty, errorMessage, FlagChip, Skeleton, StatusChip } from '../components/ui'
import { api } from '../lib/api'
import { formatDate, formatDateTime, formatTime } from '../lib/dates'
import { downloadExcel, downloadPdf, pathOf } from '../lib/exports'
import { DRYER_LAYOUT, dryerLabel, hasSourceRow, readingSource, RICE_GROUPS, riceGroupLabel, riceLabel, riceShortLabel, shownSourceParams, useMasters, type DryerTextKey } from '../lib/masters'
import { breach, describeRange, fmt, limitBook, type LimitLookup } from '../lib/quality'
import type { Audit, DryerReport, LineState, Masters, Param, ReportType, RiceReport } from '../lib/types'

type AnyReport = (RiceReport & { kind: 'RICE' }) | (DryerReport & { kind: 'DRYER' })

const dash = (v: number | null | undefined) => (v === null || v === undefined ? '-' : fmt(v))

export default function ReportViewPage({ type }: { type: ReportType }) {
  const { id } = useParams()
  const { t, i18n } = useTranslation()
  const { canEdit, canManageReports: isAdmin } = useAuth()
  const masters = useMasters()
  const queryClient = useQueryClient()
  const [dialog, setDialog] = useState<'submit' | 'reopen' | null>(null)
  const [busy, setBusy] = useState(false)

  const query = useQuery({
    queryKey: ['report-view', type, id],
    queryFn: async ({ signal }): Promise<AnyReport> => {
      const data = await api.get<RiceReport | DryerReport>(`/${pathOf(type)}/${id}`, undefined, signal)
      return { ...data, kind: type } as AnyReport
    },
  })

  if (query.isError)
    return (
      <div className="pf-card">
        <Empty
          icon={Icon.error}
          title={t('sheet.notFound')}
          text={errorMessage(query.error, t)}
          action={
            <Link to="/reports" className="pf-btn">
              <Icon.back aria-hidden /> {t('sheet.backToReports')}
            </Link>
          }
        />
      </div>
    )
  if (!query.data || !masters.data)
    return (
      <div className="flex flex-col gap-4">
        <Skeleton style={{ height: '3rem', width: '40%' }} />
        <Skeleton style={{ height: '30rem', borderRadius: 'var(--pf-radius-card)' }} />
      </div>
    )

  const report = query.data
  const md = masters.data
  const editUrl =
    report.kind === 'RICE' ? `/rice?unit=${report.unitId}&date=${report.reportDate}&shift=${report.shift}` : `/paraboil?unit=${report.unitId}&date=${report.reportDate}`

  /** Submits or reopens the report, or (lineIds) only those lines of it. */
  async function change(action: 'submit' | 'reopen', lineIds?: number[]) {
    setBusy(true)
    try {
      const res = await api.post<RiceReport | DryerReport>(`/${pathOf(type)}/${report.id}/${action}`, lineIds ? { lineIds } : undefined)
      queryClient.setQueryData(['report-view', type, id], { ...res, kind: type })
      void queryClient.invalidateQueries({ queryKey: ['reports'] })
      void queryClient.invalidateQueries({ queryKey: [type === 'RICE' ? 'rice-report' : 'dryer-report'] })
      toast.ok(t(action === 'submit' ? 'entry.submitted' : 'entry.reopened'))
      setDialog(null)
    } catch (err) {
      toast.error(errorMessage(err, t))
    } finally {
      setBusy(false)
    }
  }

  async function download(kind: 'excel' | 'pdf') {
    try {
      if (kind === 'excel') await downloadExcel(type, report.id, report.reportDate)
      else await downloadPdf(type, report.id, md)
      toast.ok(t(kind === 'excel' ? 'reports.excelReady' : 'reports.pdfReady'))
    } catch (err) {
      toast.error(t('reports.downloadFailed'), errorMessage(err, t))
    }
  }

  // Lines are submitted on their own: an admin can reopen the whole report or one line.
  const states = report.kind === 'RICE' ? report.lines.map((l) => l.state) : report.sections.map((s) => s.state)
  const someSubmitted = states.some((s) => s?.status === 'SUBMITTED')
  const reopenLine = isAdmin ? (lineId: number) => void change('reopen', [lineId]) : undefined

  const sheetTitle =
    report.kind === 'RICE'
      ? t('reportType.RICE_sheet', { unit: report.unitName, shift: t(`shift.${report.shift}`).toLowerCase() })
      : t('reportType.DRYER_sheet', { unit: report.unitName })

  return (
    <>
      <div className="pf-page-head pf-no-print pf-rise">
        <div className="pf-page-head__text">
          <Link to="/reports" className="pf-eyebrow pf-backlink">
            <Icon.back aria-hidden width={14} height={14} /> {t('sheet.backToReports')}
          </Link>
          <h1 className="pf-page-head__title">{t(`reportType.${report.kind}`)}</h1>
          <p className="pf-page-head__desc flex flex-wrap items-center gap-2">
            {report.unitName} · {formatDate(report.reportDate, i18n.language, 'long')}
            {report.kind === 'RICE' && <> · {t(`shift.${report.shift}`)}</>}
            <StatusChip status={report.status} />
            <FlagChip count={report.outOfLimitCount} />
          </p>
        </div>
        <div className="pf-page-head__actions">
          {canEdit && report.status === 'DRAFT' && (
            <Link to={editUrl} className="pf-btn">
              <Icon.edit aria-hidden /> {t('reports.openInSheet')}
            </Link>
          )}
          <button type="button" className="pf-btn" onClick={() => void download('excel')}>
            <Icon.excel aria-hidden /> <span className="max-sm:hidden">Excel</span>
          </button>
          <button type="button" className="pf-btn" onClick={() => void download('pdf')}>
            <Icon.pdf aria-hidden /> <span className="max-sm:hidden">PDF</span>
          </button>
          <button type="button" className="pf-btn" onClick={() => window.print()}>
            <Icon.print aria-hidden /> <span className="max-sm:hidden">{t('common.print')}</span>
          </button>
          {canEdit && report.status === 'DRAFT' && (
            <button type="button" className="pf-btn pf-btn--primary" onClick={() => setDialog('submit')}>
              <Icon.submit aria-hidden /> {t('entry.submit')}
            </button>
          )}
          {isAdmin && (report.status === 'SUBMITTED' || someSubmitted) && (
            <button type="button" className="pf-btn pf-btn--accent" onClick={() => setDialog('reopen')}>
              <Icon.reopen aria-hidden /> {t('entry.reopen')}
            </button>
          )}
        </div>
      </div>

      <article className="pf-sheet pf-rise-2" aria-label={sheetTitle}>
        <header className="pf-sheet__head">
          <img className="pf-sheet__logo" src="/logo.png" alt="" />
          <div className="min-w-0">
            <div className="pf-sheet__org">{t('app.companyFull')}</div>
            <div className="pf-sheet__title">{sheetTitle}</div>
          </div>
          <dl className="pf-sheet__meta">
            <dt>{t('sheet.date')}</dt>
            <dd>{formatDate(report.reportDate, i18n.language, 'medium')}</dd>
            {report.kind === 'RICE' && (
              <>
                <dt>{t('sheet.shift')}</dt>
                <dd>{t(`shift.${report.shift}`)}</dd>
              </>
            )}
            <dt>{t('sheet.status')}</dt>
            <dd>{t(`status.${report.status}`)}</dd>
            <dt>{t('sheet.flagged')}</dt>
            <dd>{report.outOfLimitCount}</dd>
          </dl>
        </header>

        {report.kind === 'RICE' ? <RiceSheet report={report} masters={md} onReopen={reopenLine} busy={busy} t={t} /> : <DryerSheet report={report} masters={md} onReopen={reopenLine} busy={busy} t={t} />}

        <SheetFooter audit={report.audit} lang={i18n.language} t={t} />
      </article>

      <ConfirmDialog
        open={dialog === 'submit'}
        onOpenChange={(o) => !o && setDialog(null)}
        title={t('entry.submitTitle')}
        body={t('entry.submitBody')}
        confirmLabel={t('entry.submit')}
        icon={Icon.submit}
        busy={busy}
        onConfirm={() => void change('submit')}
      >
        {report.outOfLimitCount > 0 && (
          <div className="pf-alert pf-alert--flag">
            <Icon.warn aria-hidden />
            <div className="pf-alert__body">{t('entry.submitFlagged', { count: report.outOfLimitCount })}</div>
          </div>
        )}
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === 'reopen'}
        onOpenChange={(o) => !o && setDialog(null)}
        title={t('entry.reopenTitle')}
        body={t('entry.reopenBody')}
        confirmLabel={t('entry.reopen')}
        icon={Icon.unlock}
        busy={busy}
        onConfirm={() => void change('reopen')}
      />
    </>
  )
}

function FlagCell({ value, range, line, sources, t }: { value: number | null | undefined; range: ReturnType<LimitLookup>; line?: string; sources?: string[]; t: TFunction }) {
  const b = breach(range, value)
  const notMixed = !!sources?.length && value !== null && value !== undefined
  const sourceTip = notMixed ? t('sources.cellTip', { names: sources!.join(', ') }) : ''
  if (!b && !notMixed) return <td>{dash(value)}</td>
  const tip = [b ? t(b === 'high' ? 'entry.tipHigh' : 'entry.tipLow', { range: describeRange(range) }) : '', sourceTip].filter(Boolean).join(' · ')
  return (
    <td data-flag={b || undefined} data-not-mixed={notMixed ? '' : undefined} title={tip} aria-label={`${dash(value)}, ${tip}${line ? ` (${line})` : ''}`}>
      {dash(value)}
    </td>
  )
}

/** A line's own state in the section head: submitted by whom, or still a draft; an admin can reopen just this line. */
function LineStateChip({ lineId, code, state, onReopen, busy, t }: { lineId: number; code?: string; state?: LineState; onReopen?: (lineId: number) => void; busy: boolean; t: TFunction }) {
  const { i18n } = useTranslation()
  if (!state) return null
  if (state.status !== 'SUBMITTED') return <span className="pf-chip pf-no-print">{t('lineState.draft')}</span>
  return (
    <>
      <span className="pf-chip pf-chip--ok" title={state.submittedAt ? formatDateTime(state.submittedAt, i18n.language) : undefined}>
        <Icon.lock aria-hidden width={12} height={12} /> {t('lineState.submittedBy', { name: state.submittedBy ?? '' })}
      </span>
      {onReopen && (
        <button type="button" className="pf-btn pf-btn--sm pf-btn--ghost pf-no-print" disabled={busy} onClick={() => onReopen(lineId)} aria-label={t('lineState.reopenLine', { line: code ?? '' })}>
          <Icon.reopen aria-hidden /> {t('entry.reopen')}
        </button>
      )}
    </>
  )
}

function RiceSheet({ report, masters, onReopen, busy, t }: { report: RiceReport; masters: Masters; onReopen?: (lineId: number) => void; busy: boolean; t: TFunction }) {
  const params = masters.riceParams
  const limits = limitBook(masters.limits, 'RICE')
  const shown = shownSourceParams(masters, params)
  if (report.lines.length === 0) return <p className="pf-muted">{t('sheet.empty')}</p>

  const groups: Array<{ key: string; label: string | null; span: number; param: Param }> = []
  for (const p of params) {
    const g = RICE_GROUPS[p.key]
    const last = groups[groups.length - 1]
    if (g && last && last.key === g) last.span++
    else groups.push({ key: g ?? p.key, label: g ? riceGroupLabel(t, g) : null, span: 1, param: p })
  }

  const head = (
    <thead>
      <tr>
        <th rowSpan={2} scope="col">
          {t('cols.time')}
        </th>
        {groups.map((g) =>
          g.label ? (
            <th key={g.key} colSpan={g.span} scope="colgroup">
              {g.label}
            </th>
          ) : (
            <th key={g.key} rowSpan={2} scope="col">
              {riceShortLabel(t, g.param)}
            </th>
          ),
        )}
      </tr>
      <tr>
        {params
          .filter((p) => RICE_GROUPS[p.key])
          .map((p) => (
            <th key={p.key} scope="col" title={riceLabel(t, p)}>
              {riceShortLabel(t, p)}
            </th>
          ))}
      </tr>
    </thead>
  )

  return (
    <>
      {report.lines.map((line) => (
        <section key={line.lineId} className="pf-sheet__section">
          <div className="pf-sheet__section-head">
            <span className="pf-code">{line.lineCode}</span>
            <span className="pf-sheet__section-title">{line.varietyLabel}</span>
            {line.yielding !== null && line.yielding !== undefined && (
              <span className="pf-chip pf-chip--primary pf-chip--lg">{t('sheet.yieldingValue', { value: fmt(line.yielding) })}</span>
            )}
            <LineStateChip lineId={line.lineId} code={line.lineCode} state={line.state} onReopen={onReopen} busy={busy} t={t} />
          </div>
          <div className="pf-sheet__scroll">
            <table>
              {head}
              <tbody>
                {line.readings.map((r) => (
                  <Fragment key={r.time}>
                    <tr>
                      <th scope="row">{formatTime(r.time)}</th>
                      {params.map((p) => (
                        <FlagCell key={p.key} value={r.values[p.key]} range={limits(line.lineId, p.key)} sources={r.sources?.[p.key]} t={t} />
                      ))}
                    </tr>
                    {hasSourceRow(r, shown) && (
                      <tr className="pf-sheet__source-row">
                        <th scope="row" aria-label={t('sources.rowFor', { time: formatTime(r.time) })}>
                          {t('sources.row')}
                        </th>
                        {params.map((p) => {
                          const src = shown.includes(p) ? readingSource(r, p.key) : null
                          if (!src) return <td key={p.key} />
                          return (
                            <td key={p.key} data-not-mixed={src === 'mixed' ? undefined : ''}>
                              {src === 'mixed' ? t('sources.mixed') : src.join(', ')}
                            </td>
                          )
                        })}
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">{t('common.average')}</th>
                  {params.map((p) => (
                    <td key={p.key}>{dash(line.averages?.[p.key])}</td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      ))}
      {report.lines.length > 1 && (
        <section className="pf-sheet__section">
          <div className="pf-sheet__section-head">
            <span className="pf-sheet__section-title">{t('sheet.allMills')}</span>
            {report.millYielding !== null && report.millYielding !== undefined && (
              <span className="pf-chip pf-chip--primary pf-chip--lg">{t('sheet.yieldingValue', { value: fmt(report.millYielding) })}</span>
            )}
          </div>
          <div className="pf-sheet__scroll">
            <table>
              {head}
              <tfoot>
                <tr>
                  <th scope="row">{t('common.average')}</th>
                  {params.map((p) => (
                    <td key={p.key}>{dash(report.millAverages?.[p.key])}</td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}
    </>
  )
}


function DryerSheet({ report, masters, onReopen, busy, t }: { report: DryerReport; masters: Masters; onReopen?: (lineId: number) => void; busy: boolean; t: TFunction }) {
  const limits = limitBook(masters.limits, 'DRYER')
  const byKey = new Map(masters.dryerParams.map((p) => [p.key, p]))
  if (report.sections.length === 0) return <p className="pf-muted">{t('sheet.empty')}</p>
  // The defect column's heading in the all-lines average: the lines' own heading when they all share one.
  const defects = new Set(report.sections.map((s) => (s.defectLabel ?? '').trim().toLowerCase()))
  const sharedDefect = defects.size === 1 ? report.sections[0].defectLabel : null
  return (
    <>
      {report.sections.map((s) => (
        <section key={s.lineId} className="pf-sheet__section">
          <div className="pf-sheet__section-head">
            <span className="pf-code">{s.lineCode}</span>
            <span className="pf-sheet__section-title">{s.processLabel}</span>
            <span className="pf-muted text-sm">{t('paraboil.batches', { count: s.rows.length })}</span>
            <LineStateChip lineId={s.lineId} code={s.lineCode} state={s.state} onReopen={onReopen} busy={busy} t={t} />
          </div>
          <div className="pf-sheet__scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">{t('cols.sno')}</th>
                  {DRYER_LAYOUT.map((c) => (
                    <th key={c.key} scope="col">
                      {c.kind === 'number' ? dryerLabel(t, c.key, byKey.get(c.key)?.label ?? c.key, s.defectLabel) : t(`cols.${c.key}` as never)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {s.rows.map((row, i) => (
                  <tr key={i}>
                    <th scope="row">{row.serialNo}</th>
                    {DRYER_LAYOUT.map((c) =>
                      c.kind === 'number' ? (
                        <FlagCell key={c.key} value={row.values[c.key]} range={limits(s.lineId, c.key)} t={t} />
                      ) : (
                        <td key={c.key} className={c.key === 'remarks' || c.key === 'operator' || c.key === 'qcSupervisor' ? 'pf-sheet__text' : undefined}>
                          {c.key === 'time' ? formatTime(row.time) : ((row as unknown as Record<DryerTextKey, string | null>)[c.key as DryerTextKey] ?? '')}
                        </td>
                      ),
                    )}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">{t('common.average')}</th>
                  {DRYER_LAYOUT.map((c) => (
                    <td key={c.key}>{c.kind === 'number' && byKey.get(c.key)?.averaged !== false ? dash(s.averages?.[c.key]) : ''}</td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      ))}
      {report.sections.length > 1 && (
        <section className="pf-sheet__section">
          <div className="pf-sheet__section-head">
            <span className="pf-sheet__section-title">{t('sheet.allDryers')}</span>
          </div>
          <div className="pf-sheet__scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">{t('cols.sno')}</th>
                  {DRYER_LAYOUT.map((c) => (
                    <th key={c.key} scope="col">
                      {c.kind === 'number' ? dryerLabel(t, c.key, byKey.get(c.key)?.label ?? c.key, sharedDefect) : t(`cols.${c.key}` as never)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tfoot>
                <tr>
                  <th scope="row">{t('common.average')}</th>
                  {DRYER_LAYOUT.map((c) => (
                    <td key={c.key}>{c.kind === 'number' && byKey.get(c.key)?.averaged !== false ? dash(report.lineAverages?.[c.key]) : ''}</td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}
    </>
  )
}

function SheetFooter({ audit, lang, t }: { audit: Audit; lang: string; t: TFunction }) {
  const who = (name: string | null, time: string | null) => (name ? `${name} · ${formatDateTime(time, lang)}` : '—')
  return (
    <footer className="pf-sheet__foot">
      <div>
        <div className="pf-label">{t('sheet.recordedBy')}</div>
        <div className="font-semibold">{who(audit.createdBy, audit.createdAt)}</div>
        <div className="pf-label mt-3">{t('sheet.updatedBy')}</div>
        <div className="font-semibold">{who(audit.updatedBy, audit.updatedAt)}</div>
      </div>
      <div>
        <div className="pf-label">{t('sheet.submittedBy')}</div>
        <div className="font-semibold">{audit.submittedBy ? who(audit.submittedBy, audit.submittedAt) : t('sheet.notSubmitted')}</div>
        <div className="mt-3 flex items-center gap-2 text-sm">
          <span className="pf-sheet__legend-flag" aria-hidden /> {t('sheet.legendFlag')}
        </div>
      </div>
      <div className="pf-sheet__sign">{t('sheet.signQc')}</div>
      <div className="pf-sheet__sign">{t('sheet.signManager')}</div>
    </footer>
  )
}

