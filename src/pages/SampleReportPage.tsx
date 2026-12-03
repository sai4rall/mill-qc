// Sample turnaround (admins): when each truck's sample was collected, when it reached the lab, and how long that took.
// Filters live in the address bar (so a view can be bookmarked or shared); the server pages the rows.
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { Icon } from '../components/icons'
import { Pagination } from '../components/Pagination'
import { Empty, errorMessage, PageHeader, Segmented, Skeleton } from '../components/ui'
import { api } from '../lib/api'
import { formatDate, formatDateTime, todayISO } from '../lib/dates'
import { formatMinutes, RANGES, rangeDays, type Range } from '../lib/duration'
import { useMasters } from '../lib/masters'
import type { TurnaroundReport } from '../lib/types'
import { accept, TRUCK_CHARS } from '../lib/validation'

type Status = 'ALL' | 'AT_LAB' | 'WAITING'
const SIZES = [25, 50, 100]

export default function SampleReportPage() {
  const { t, i18n } = useTranslation()
  const masters = useMasters()
  const units = masters.data?.units ?? []
  const [search, setSearch] = useSearchParams()
  const today = todayISO()
  const range: Range = RANGES.includes(search.get('range') as Range) ? (search.get('range') as Range) : 'today'
  const { from, to } = rangeDays(range, today, search.get('from'), search.get('to'))
  const status: Status = search.get('status') === 'AT_LAB' || search.get('status') === 'WAITING' ? (search.get('status') as Status) : 'ALL'
  const unitId = Number(search.get('unit')) || null
  const truck = search.get('truck') ?? ''
  const page = Math.max(0, Number(search.get('page')) || 0)
  const size = SIZES.includes(Number(search.get('size'))) ? Number(search.get('size')) : 25
  const [truckDraft, setTruckDraft] = useState(truck)

  /** Changes filters; any filter change goes back to the first page. */
  function set(changes: Record<string, string | null>, keepPage = false) {
    const p = new URLSearchParams(search)
    for (const [k, v] of Object.entries(changes)) {
      if (v === null || v === '') p.delete(k)
      else p.set(k, v)
    }
    if (!keepPage) p.delete('page')
    setSearch(p, { replace: true })
  }

  const report = useQuery({
    queryKey: ['sample-report', { from, to, status, unitId, truck, page, size }],
    queryFn: ({ signal }) =>
      api.get<TurnaroundReport>('/samples/report', { from, to, status: status === 'ALL' ? undefined : status, unitId, truck: truck || undefined, page, size }, signal),
    placeholderData: keepPreviousData,
  })
  const data = report.data
  const sum = data?.summary

  return (
    <>
      <PageHeader eyebrow={t('nav.samples')} title={t('sampleReport.title')} description={t('sampleReport.help')} />

      <section className="pf-card mb-5">
        <div className="flex flex-wrap items-end gap-4 p-4">
          <div className="pf-field pf-wrap-choices">
            <span className="pf-field__label">{t('sampleReport.period')}</span>
            <Segmented<Range>
              label={t('sampleReport.period')}
              value={range}
              onChange={(v) => set({ range: v === 'today' ? null : v, from: v === 'custom' ? from : null, to: v === 'custom' ? to : null })}
              options={RANGES.map((r) => ({ value: r, label: t(`sampleReport.range.${r}`) }))}
            />
          </div>
          {range === 'custom' && (
            <>
              <div className="pf-field">
                <label className="pf-field__label" htmlFor="sr-from">
                  {t('common.from')}
                </label>
                <input id="sr-from" type="date" className="pf-input w-[8.75rem]" value={from} max={today} onChange={(e) => e.target.value && set({ from: e.target.value })} />
              </div>
              <div className="pf-field">
                <label className="pf-field__label" htmlFor="sr-to">
                  {t('common.to')}
                </label>
                <input id="sr-to" type="date" className="pf-input w-[8.75rem]" value={to} max={today} onChange={(e) => e.target.value && set({ to: e.target.value })} />
              </div>
            </>
          )}
          {units.length > 1 && (
            <div className="pf-field">
              <label className="pf-field__label" htmlFor="sr-unit">
                {t('samples.unit')}
              </label>
              <select id="sr-unit" className="pf-select w-44" value={unitId ?? ''} onChange={(e) => set({ unit: e.target.value || null })}>
                <option value="">{t('samples.allUnits')}</option>
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="pf-field">
            <span className="pf-field__label">{t('common.status')}</span>
            <Segmented<Status>
              label={t('common.status')}
              value={status}
              onChange={(v) => set({ status: v === 'ALL' ? null : v })}
              options={[
                { value: 'ALL', label: t('sampleReport.statusAll') },
                { value: 'AT_LAB', label: t('samples.atLab') },
                { value: 'WAITING', label: t('samples.waiting') },
              ]}
            />
          </div>
          <form
            className="pf-field"
            onSubmit={(e) => {
              e.preventDefault()
              set({ truck: truckDraft.trim() || null })
            }}
          >
            <label className="pf-field__label" htmlFor="sr-truck">
              {t('sampleReport.truckSearch')}
            </label>
            <div className="flex gap-2">
              <input
                id="sr-truck"
                className="pf-input w-40 pf-num"
                value={truckDraft}
                maxLength={20}
                placeholder="AP 39"
                onChange={(e) => setTruckDraft((p) => accept(e.target.value.toUpperCase(), p, TRUCK_CHARS))}
                onBlur={() => truckDraft.trim() !== truck && set({ truck: truckDraft.trim() || null })}
              />
              {truck && (
                <button
                  type="button"
                  className="pf-btn pf-btn--ghost pf-btn--sm"
                  onClick={() => {
                    setTruckDraft('')
                    set({ truck: null })
                  }}
                >
                  {t('sampleReport.clear')}
                </button>
              )}
            </div>
          </form>
        </div>
        <p className="pf-muted px-4 pb-4 text-[length:var(--pf-text-sm)]">
          {from === to ? formatDate(from, i18n.language, 'long') : t('sampleReport.between', { from: formatDate(from, i18n.language), to: formatDate(to, i18n.language) })}
        </p>
      </section>

      {report.isError ? (
        <Empty icon={Icon.error} title={t('errors.loadFailed')} text={errorMessage(report.error, t)} />
      ) : !data || !sum ? (
        <Skeleton style={{ height: '20rem', borderRadius: 'var(--pf-radius-card)' }} />
      ) : (
        <>
          <div className="pf-sample-stats mb-5">
            <Stat label={t('sampleReport.samples')} value={String(sum.samples)} meta={t('sampleReport.atLabWaiting', { atLab: sum.atLab, waiting: sum.waiting })} icon={Icon.truck} />
            <Stat label={t('sampleReport.average')} value={formatMinutes(sum.averageMinutes, t)} meta={t('sampleReport.median', { value: formatMinutes(sum.medianMinutes, t) })} icon={Icon.clock} />
            <Stat
              label={t('sampleReport.longest')}
              value={formatMinutes(sum.longestMinutes, t)}
              meta={t('sampleReport.shortest', { value: formatMinutes(sum.shortestMinutes, t) })}
              icon={Icon.trend}
            />
            <Stat
              label={t('sampleReport.stillWaiting')}
              value={String(sum.waiting)}
              meta={sum.longestWaitingMinutes !== null ? t('sampleReport.longestWait', { value: formatMinutes(sum.longestWaitingMinutes, t) }) : t('sampleReport.noneWaiting')}
              icon={Icon.warn}
              tone={sum.waiting > 0 ? 'warn' : undefined}
            />
          </div>

          <section className="pf-card">
            {data.rows.length === 0 ? (
              <Empty icon={Icon.truck} title={t('sampleReport.empty')} />
            ) : (
              <div className="overflow-x-auto" aria-busy={report.isFetching || undefined}>
                <table className="pf-table pf-table--stack">
                  <thead>
                    <tr>
                      <th scope="col">{t('samples.colTruck')}</th>
                      {units.length > 1 && <th scope="col">{t('samples.unit')}</th>}
                      <th scope="col">{t('sampleReport.collected')}</th>
                      <th scope="col">{t('sampleReport.atLabCol')}</th>
                      <th scope="col" className="text-right">
                        {t('sampleReport.timeTaken')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map(({ sample: s, minutesToLab, waitingMinutes }) => (
                      <tr key={s.id}>
                        <td className="pf-stack-head">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="pf-sample-today__truck pf-num">{s.truckNumber}</span>
                            {s.repeatNo > 1 && <span className="pf-chip pf-chip--warn">{t('samples.repeatChip', { n: s.repeatNo })}</span>}
                          </div>
                        </td>
                        {units.length > 1 && <td data-label={t('samples.unit')}>{s.unitName}</td>}
                        <td data-label={t('sampleReport.collected')}>
                          <div className="pf-num">{formatDateTime(s.collectedAt, i18n.language)}</div>
                          <div className="pf-muted text-xs">{s.collectedByName}</div>
                        </td>
                        <td data-label={t('sampleReport.atLabCol')}>
                          {s.labSubmittedAt ? (
                            <>
                              <div className="pf-num">{formatDateTime(s.labSubmittedAt, i18n.language)}</div>
                              <div className="pf-muted text-xs">{s.labSubmittedByName}</div>
                            </>
                          ) : (
                            <span className="pf-chip pf-chip--warn">{t('samples.waiting')}</span>
                          )}
                        </td>
                        <td className="text-right pf-num" data-label={t('sampleReport.timeTaken')}>
                          {minutesToLab !== null ? (
                            <strong>{formatMinutes(minutesToLab, t)}</strong>
                          ) : (
                            <span className="pf-muted">{t('sampleReport.waitingFor', { value: formatMinutes(waitingMinutes, t) })}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <Pagination
              page={data.page}
              size={data.size}
              totalRows={data.totalRows}
              totalPages={data.totalPages}
              sizes={SIZES}
              onPage={(p) => set({ page: p === 0 ? null : String(p) }, true)}
              onSize={(s) => set({ size: s === 25 ? null : String(s) })}
            />
          </section>
        </>
      )}
    </>
  )
}

function Stat(props: { label: string; value: string; meta: string; icon: typeof Icon.clock; tone?: 'warn' }) {
  const StatIcon = props.icon
  return (
    <article className="pf-stat" data-tone={props.tone}>
      <span className="pf-stat__icon" aria-hidden>
        <StatIcon />
      </span>
      <h3 className="pf-stat__label">{props.label}</h3>
      <div className="pf-stat__value">{props.value}</div>
      <div className="pf-stat__meta">{props.meta}</div>
    </article>
  )
}
