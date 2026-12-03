// Rice reports and Paraboil reports (Figma 4.1 / 4.3): filters in one card, one row per report with View, Excel and PDF.
// /reports without a type lists both kinds (the dashboard's "All reports" link).
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/auth'
import { Icon } from '../components/icons'
import { toast } from '../components/toast'
import { Empty, errorMessage, FlagChip, PageHeader, Segmented, Skeleton, StatusChip, Switch } from '../components/ui'
import { api } from '../lib/api'
import { addDays, formatDate, formatDateTime, isISODate, todayISO } from '../lib/dates'
import { downloadExcel, downloadPdf, slugOf } from '../lib/exports'
import { activeUnits, linesOf, useMasters } from '../lib/masters'
import type { ReportStatus, ReportSummary, ReportType, Shift } from '../lib/types'

type TypeFilter = 'ALL' | ReportType
type StatusFilter = 'ALL' | ReportStatus
type ShiftFilter = 'ALL' | Shift

export default function ReportsPage({ fixedType }: { fixedType?: ReportType }) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const { canEdit } = useAuth()
  const masters = useMasters()
  const [search, setSearch] = useSearchParams()
  const units = activeUnits(masters.data)

  const today = todayISO()
  const toParam = search.get('to')
  const fromParam = search.get('from')
  const to = isISODate(toParam) ? toParam : today
  const from = isISODate(fromParam) ? fromParam : addDays(to, -29)
  const typeParam = search.get('type')
  const type: TypeFilter = fixedType ?? (typeParam === 'RICE' || typeParam === 'DRYER' ? typeParam : 'ALL')
  const statusParam = search.get('status')
  const status: StatusFilter = statusParam === 'DRAFT' || statusParam === 'SUBMITTED' ? statusParam : 'ALL'
  const shiftParam = search.get('shift')
  const shift: ShiftFilter = type === 'RICE' && (shiftParam === 'DAY' || shiftParam === 'NIGHT') ? shiftParam : 'ALL'
  const unitId = Number(search.get('unit')) || null
  const lineId = type === 'DRYER' ? Number(search.get('line')) || null : null
  const flagged = search.get('flagged') === '1'
  const dryerLines = linesOf(masters.data, unitId, 'DRYER')

  const query = useQuery({
    queryKey: ['reports', { type, from, to, status, unitId, flagged, shift, lineId }],
    queryFn: ({ signal }) =>
      api.get<ReportSummary[]>(
        '/reports',
        {
          type: type === 'ALL' ? undefined : type,
          from: from <= to ? from : to,
          to: from <= to ? to : from,
          status: status === 'ALL' ? undefined : status,
          unitId,
          flagged: flagged || undefined,
          shift: shift === 'ALL' ? undefined : shift,
          lineId,
        },
        signal,
      ),
    placeholderData: keepPreviousData,
  })

  function set(changes: Record<string, string | null>) {
    const p = new URLSearchParams(search)
    for (const [k, v] of Object.entries(changes)) {
      if (v === null || v === '') p.delete(k)
      else p.set(k, v)
    }
    setSearch(p, { replace: true })
  }
  const clear = () => setSearch(new URLSearchParams(), { replace: true })

  const presets = [7, 30, 90] as const
  const activePreset = to === today ? presets.find((n) => from === addDays(today, -(n - 1))) : undefined
  const filtered = status !== 'ALL' || shift !== 'ALL' || unitId !== null || lineId !== null || flagged || !!fromParam || !!toParam || (!fixedType && type !== 'ALL')

  const rows = useMemo(() => query.data ?? [], [query.data])
  const submitted = rows.filter((r) => r.status === 'SUBMITTED').length
  const withFlags = rows.filter((r) => r.outOfLimitCount > 0).length

  async function excel(r: ReportSummary) {
    try {
      await downloadExcel(r.type, r.id, r.reportDate)
      toast.ok(t('reports.excelReady'))
    } catch (err) {
      toast.error(t('reports.downloadFailed'), errorMessage(err, t))
    }
  }
  async function pdf(r: ReportSummary) {
    if (!masters.data) return
    try {
      await downloadPdf(r.type, r.id, masters.data)
      toast.ok(t('reports.pdfReady'))
    } catch (err) {
      toast.error(t('reports.downloadFailed'), errorMessage(err, t))
    }
  }
  const sheetUrl = (r: ReportSummary) => `/reports/${slugOf(r.type)}/${r.id}`

  const unitName = (units.find((u) => u.id === unitId) ?? units[0])?.name
  const title = type === 'RICE' ? t('nav.riceReports') : type === 'DRYER' ? t('nav.paraboilReports') : t('reports.title')
  const eyebrow = type === 'RICE' ? t('nav.rice') : type === 'DRYER' ? t('nav.paraboil') : t('nav.review')
  const description = type === 'RICE' ? t('reports.riceSubtitle') : type === 'DRYER' ? t('reports.paraboilSubtitle') : t('reports.subtitle')
  const action =
    canEdit && type === 'RICE' ? (
      <Link to="/rice" className="pf-btn pf-btn--primary pf-btn--lg">
        <Icon.add aria-hidden />
        {t('nav.enterReadings')}
      </Link>
    ) : canEdit && type === 'DRYER' ? (
      <Link to="/paraboil" className="pf-btn pf-btn--primary pf-btn--lg">
        <Icon.add aria-hidden />
        {t('reports.addBatch')}
      </Link>
    ) : undefined

  const showType = type === 'ALL'
  const countLabel = type === 'DRYER' ? t('reports.colBatches') : t('reports.colReadings')

  return (
    <>
      <PageHeader eyebrow={unitName ? `${eyebrow} · ${unitName}` : eyebrow} title={title} description={description} actions={action} />

      <div className="pf-filters pf-rise-2" role="search">
        <div className="pf-filters__group">
          {!fixedType && (
            <div className="pf-field">
              <span className="pf-field__label">{t('reports.type')}</span>
              <Segmented
                label={t('reports.type')}
                value={type}
                onChange={(v) => set({ type: v === 'ALL' ? null : v, shift: null, line: null })}
                options={[
                  { value: 'ALL', label: t('reports.allTypes') },
                  { value: 'RICE', label: t('reports.rice') },
                  { value: 'DRYER', label: t('reports.paraboil') },
                ]}
              />
            </div>
          )}
          <div className="pf-field">
            <label className="pf-field__label" htmlFor="rep-from">
              {t('common.from')}
            </label>
            <input id="rep-from" type="date" className="pf-input w-[8.75rem]" value={from} max={today} onChange={(e) => e.target.value && set({ from: e.target.value })} />
          </div>
          <div className="pf-field">
            <label className="pf-field__label" htmlFor="rep-to">
              {t('common.to')}
            </label>
            <input id="rep-to" type="date" className="pf-input w-[8.75rem]" value={to} max={today} onChange={(e) => e.target.value && set({ to: e.target.value })} />
          </div>
          <Segmented
            label={t('reports.period')}
            value={activePreset ? String(activePreset) : ''}
            onChange={(v) => set({ from: addDays(today, -(Number(v) - 1)), to: today })}
            options={presets.map((n) => ({ value: String(n), label: t(`reports.last${n}`) }))}
          />
          {type === 'RICE' && (
            <div className="pf-field">
              <span className="pf-field__label">{t('common.shift')}</span>
              <Segmented<ShiftFilter>
                label={t('common.shift')}
                value={shift}
                onChange={(v) => set({ shift: v === 'ALL' ? null : v })}
                options={[
                  { value: 'ALL', label: t('reports.allTypes') },
                  { value: 'DAY', label: t('shift.DAY') },
                  { value: 'NIGHT', label: t('shift.NIGHT') },
                ]}
              />
            </div>
          )}
          {type === 'DRYER' && (
            <div className="pf-field">
              <label className="pf-field__label" htmlFor="rep-line">
                {t('reports.line')}
              </label>
              <select id="rep-line" className="pf-select w-[8.5rem]" value={lineId ?? ''} onChange={(e) => set({ line: e.target.value || null })}>
                <option value="">{t('reports.allLines')}</option>
                {dryerLines.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.code}
                  </option>
                ))}
              </select>
            </div>
          )}
          {units.length > 1 && (
            <div className="pf-field">
              <label className="pf-field__label" htmlFor="rep-unit">
                {t('common.unit')}
              </label>
              <select id="rep-unit" className="pf-select w-36" value={unitId ?? ''} onChange={(e) => set({ unit: e.target.value || null, line: null })}>
                <option value="">{t('reports.allUnits')}</option>
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="pf-field">
            <label className="pf-field__label" htmlFor="rep-status">
              {t('common.status')}
            </label>
            <select id="rep-status" className="pf-select w-[9.5rem]" value={status} onChange={(e) => set({ status: e.target.value === 'ALL' ? null : e.target.value })}>
              <option value="ALL">{t('reports.allStatuses')}</option>
              <option value="DRAFT">{t('status.DRAFT')}</option>
              <option value="SUBMITTED">{t('status.SUBMITTED')}</option>
            </select>
          </div>
        </div>
        <div className="pf-filters__end">
          {filtered && (
            <button type="button" className="pf-btn pf-btn--ghost pf-btn--sm" onClick={clear}>
              <Icon.close aria-hidden />
              {t('common.clearFilters')}
            </button>
          )}
          <label className="pf-check">
            <Switch checked={flagged} onChange={(v) => set({ flagged: v ? '1' : null })} label={t('reports.flaggedOnly')} />
            <span>{t('reports.flaggedOnly')}</span>
          </label>
        </div>
      </div>

      {query.isError ? (
        <div className="pf-card">
          <Empty icon={Icon.error} title={t('errors.loadFailed')} text={errorMessage(query.error, t)} action={<button className="pf-btn" onClick={() => void query.refetch()}>{t('common.retry')}</button>} />
        </div>
      ) : query.isPending ? (
        <div className="pf-card pf-card--pad flex flex-col gap-3">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} style={{ height: '2.75rem' }} />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="pf-card">
          <Empty icon={Icon.filter} title={t('reports.none')} text={t('reports.noneHint')} action={filtered ? <button className="pf-btn" onClick={clear}>{t('common.clearFilters')}</button> : undefined} />
        </div>
      ) : (
        <section className="flex flex-col gap-4 pf-rise-3" aria-busy={query.isFetching}>
          <p className="pf-muted text-[length:var(--pf-text-sm)]" role="status">
            {t('reports.summary', { count: rows.length, submitted, flagged: withFlags })}
          </p>
          <div className="pf-table-wrap">
            <table className="pf-table pf-table--reports">
              <thead>
                <tr>
                  <th scope="col">{t('reports.colDate')}</th>
                  {showType && <th scope="col">{t('reports.colReport')}</th>}
                  {type === 'RICE' && <th scope="col">{t('common.shift')}</th>}
                  {units.length > 1 && <th scope="col">{t('common.unit')}</th>}
                  <th scope="col" className="pf-table__num">
                    {countLabel}
                  </th>
                  <th scope="col">{t('reports.colFlags')}</th>
                  <th scope="col">{t('common.status')}</th>
                  <th scope="col" className="max-lg:hidden">
                    {t('reports.colSubmitted')}
                  </th>
                  <th scope="col" className="pf-table__actions">
                    <span className="pf-sr-only">{t('common.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const when = r.submittedAt ?? r.updatedAt
                  const who = r.submittedAt ? r.submittedBy : r.updatedBy
                  return (
                    <tr key={`${r.type}-${r.id}`} data-href onClick={(e) => !(e.target as HTMLElement).closest('a,button') && navigate(sheetUrl(r))}>
                      <td>
                        <Link to={sheetUrl(r)} className="pf-report-date">
                          {formatDate(r.reportDate, i18n.language)}
                        </Link>
                      </td>
                      {showType && <td>{t(`reportType.${r.type}`)}</td>}
                      {type === 'RICE' && <td>{r.shift ? t(`shift.${r.shift}`) : '—'}</td>}
                      {units.length > 1 && <td>{r.unitName}</td>}
                      <td className="pf-table__num">{r.readingCount}</td>
                      <td>
                        <FlagChip count={r.outOfLimitCount} />
                      </td>
                      <td>
                        <StatusChip status={r.status} />
                      </td>
                      <td className="max-lg:hidden">
                        <span className="pf-muted text-[0.78125rem]">
                          {formatDateTime(when, i18n.language)}
                          {who ? ` · ${who}` : ''}
                        </span>
                      </td>
                      <td className="pf-table__actions">
                        <div className="pf-row-actions">
                          <Link to={sheetUrl(r)} className="pf-btn pf-btn--sm">
                            <Icon.show aria-hidden />
                            {t('common.view')}
                          </Link>
                          <button type="button" className="pf-btn pf-btn--sm" onClick={() => void excel(r)} aria-label={`${t('common.downloadExcel')} – ${formatDate(r.reportDate, i18n.language)}`}>
                            <Icon.download aria-hidden />
                            {t('reports.excel')}
                          </button>
                          <button type="button" className="pf-btn pf-btn--sm" onClick={() => void pdf(r)} aria-label={`${t('common.downloadPdf')} – ${formatDate(r.reportDate, i18n.language)}`}>
                            <Icon.download aria-hidden />
                            {t('reports.pdf')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <p className="pf-muted text-[length:var(--pf-text-sm)]">{t('reports.footnote')}</p>
        </section>
      )}
    </>
  )
}
