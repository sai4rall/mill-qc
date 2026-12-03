import { keepPreviousData, useQuery } from '@tanstack/react-query'
import type { TFunction } from 'i18next'
import { useMemo, type ComponentType, type CSSProperties, type SVGProps } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/auth'
import { Icon } from '../components/icons'
import { Sparkline, TrendChart, type Series } from '../components/TrendChart'
import { Empty, errorMessage, PageHeader, Segmented, Skeleton, StatusChip } from '../components/ui'
import { api } from '../lib/api'
import { addDays, formatDate, todayISO } from '../lib/dates'
import { slugOf } from '../lib/exports'
import { activeUnits, dryerLabel, linesOf, riceLabel, useMasters } from '../lib/masters'
import { average, fmt } from '../lib/quality'
import type { Dashboard, Line, Masters, TrendPoint } from '../lib/types'

const PERIODS = [7, 14, 30, 90] as const
const CHART_COLORS = ['var(--pf-chart-1)', 'var(--pf-chart-2)', 'var(--pf-chart-3)', 'var(--pf-chart-4)', 'var(--pf-chart-5)']

type Better = 'lower' | 'higher' | 'neutral'

/** Colour follows the line, never its rank: the n-th line of the master list always gets the n-th colour. */
function seriesOf(lines: Line[]): Series[] {
  return lines.map((l, i) => ({ code: l.code, color: CHART_COLORS[i % CHART_COLORS.length] }))
}

/** Daily mean across lines of one reading, for the sparklines. */
function dailyMeans(points: TrendPoint[], dates: string[], param: string): Array<number | null> {
  return dates.map((d) => average(points.filter((p) => p.date === d).map((p) => p.values[param])))
}

export default function DashboardPage() {
  const { t, i18n } = useTranslation()
  const { user, canEdit } = useAuth()
  const masters = useMasters()
  const [search, setSearch] = useSearchParams()
  const units = activeUnits(masters.data)
  const unitId = Number(search.get('unit')) || units[0]?.id || null
  const unit = units.find((u) => u.id === unitId)
  const daysParam = Number(search.get('days'))
  const days = (PERIODS as readonly number[]).includes(daysParam) ? daysParam : 14
  const to = todayISO()
  const from = addDays(to, -(days - 1))

  const query = useQuery({
    queryKey: ['dashboard', unitId, from, to],
    queryFn: ({ signal }) => api.get<Dashboard>('/dashboard', { unitId, from, to }, signal),
    enabled: unitId !== null,
    placeholderData: keepPreviousData,
  })

  const dates = useMemo(() => Array.from({ length: days }, (_, i) => addDays(from, i)), [from, days])
  const riceLines = useMemo(() => linesOf(masters.data, unitId, 'RICE'), [masters.data, unitId])
  const dryerLines = useMemo(() => linesOf(masters.data, unitId, 'DRYER'), [masters.data, unitId])

  const hour = new Date().getHours()
  const greeting = t(hour < 12 ? 'dashboard.morning' : hour < 17 ? 'dashboard.afternoon' : 'dashboard.evening', { name: user?.fullName.split(' ')[0] ?? '' })

  function set(key: string, value: string) {
    const p = new URLSearchParams(search)
    p.set(key, value)
    setSearch(p, { replace: true })
  }

  const header = (
    <PageHeader
      eyebrow={formatDate(to, i18n.language, 'long')}
      title={greeting}
      size="lg"
      description={t('dashboard.subtitle', { unit: unit?.name ?? '', count: days })}
      actions={
        <>
          {units.length > 1 && (
            <select className="pf-select w-40" aria-label={t('common.unit')} value={unitId ?? ''} onChange={(e) => set('unit', e.target.value)}>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          )}
          <Segmented
            label={t('dashboard.period')}
            value={String(days)}
            onChange={(v) => set('days', v)}
            options={PERIODS.map((n) => ({ value: String(n), label: t('dashboard.days', { count: n }) }))}
          />
        </>
      }
    />
  )

  if (query.isError || masters.isError)
    return (
      <>
        {header}
        <div className="pf-card">
          <Empty icon={Icon.error} title={t('errors.loadFailed')} text={errorMessage(query.error ?? masters.error, t)} action={<button className="pf-btn" onClick={() => void query.refetch()}>{t('common.retry')}</button>} />
        </div>
      </>
    )

  const d = query.data
  if (!d || !masters.data)
    return (
      <>
        {header}
        <div className="pf-tiles">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} style={{ height: '9.5rem', borderRadius: 'var(--pf-radius-card)' }} />
          ))}
        </div>
        <Skeleton style={{ height: '20rem', borderRadius: 'var(--pf-radius-card)' }} />
      </>
    )

  const md = masters.data
  const generalRange = (type: 'RICE' | 'DRYER', param: string) => {
    const l = md.limits.find((x) => x.reportType === type && x.lineId === null && x.parameter === param)
    return l ? { min: l.minValue, max: l.maxValue } : null
  }

  return (
    <>
      {header}

      <TodayCard d={d} riceLines={riceLines} dryerLines={dryerLines} canEdit={canEdit} t={t} />

      <section className="pf-tiles pf-rise-2" aria-label={t('nav.dashboard')} aria-busy={query.isFetching}>
        <StatTile
          label={t('dashboard.kpiFinalBroken')}
          icon={Icon.percent}
          value={d.kpis.riceFinalBroken}
          previous={d.previous.riceFinalBroken}
          unit="%"
          better="lower"
          days={days}
          spark={dailyMeans(d.riceTrend, dates, 'finalBroken')}
          t={t}
        />
        <StatTile
          label={t('dashboard.kpiRiceMc')}
          icon={Icon.droplet}
          tone="info"
          value={d.kpis.riceMc}
          previous={d.previous.riceMc}
          unit="%"
          better="neutral"
          days={days}
          spark={dailyMeans(d.riceTrend, dates, 'mc')}
          t={t}
        />
        <StatTile
          label={t('dashboard.kpiYield')}
          icon={Icon.trend}
          tone="accent"
          value={d.kpis.riceYield}
          previous={d.previous.riceYield}
          unit="%"
          better="higher"
          days={days}
          spark={dailyMeans(d.riceTrend, dates, 'yielding')}
          t={t}
        />
        <StatTile
          label={t('dashboard.kpiDryerBroken')}
          icon={Icon.percent}
          value={d.kpis.dryerBroken}
          previous={d.previous.dryerBroken}
          unit="%"
          better="lower"
          days={days}
          spark={dailyMeans(d.dryerTrend, dates, 'broken')}
          meta={t('dashboard.kpiBatchesMeta', { count: d.kpis.dryerBatches })}
          t={t}
        />
        <StatTile
          label={t('dashboard.kpiDryerMc')}
          icon={Icon.droplet}
          tone="info"
          value={d.kpis.dryerMc}
          previous={d.previous.dryerMc}
          unit="%"
          better="neutral"
          days={days}
          spark={dailyMeans(d.dryerTrend, dates, 'mc')}
          t={t}
        />
        <StatTile
          label={t('dashboard.kpiOutOfLimit')}
          icon={Icon.flag}
          tone="flag"
          value={d.kpis.outOfLimit}
          previous={d.previous.outOfLimit}
          better="lower"
          days={days}
          integer
          meta={t('dashboard.kpiReportsMeta', { reports: d.kpis.reports, readings: d.kpis.readings })}
          t={t}
        />
      </section>

      {d.kpis.reports === 0 ? (
        <div className="pf-card">
          <Empty
            icon={Icon.chart}
            title={t('dashboard.noData')}
            text={canEdit ? t('dashboard.noDataHint') : undefined}
            action={
              canEdit ? (
                <div className="flex flex-wrap justify-center gap-2">
                  <Link to="/rice" className="pf-btn pf-btn--primary">
                    <Icon.rice aria-hidden /> {t('dashboard.openRice')}
                  </Link>
                  <Link to="/paraboil" className="pf-btn">
                    <Icon.paraboil aria-hidden /> {t('dashboard.openParaboil')}
                  </Link>
                </div>
              ) : undefined
            }
          />
        </div>
      ) : (
        <>
          <div className="pf-chart-grid pf-rise-3">
            <TrendChart
              title={`${riceLabel(t, { key: 'finalBroken', label: 'Final broken', group: null })} %`}
              subtitle={`${t('dashboard.riceChart')} · ${t('dashboard.riceChartHint')}`}
              dates={dates}
              series={seriesOf(riceLines)}
              points={d.riceTrend}
              param="finalBroken"
              range={generalRange('RICE', 'finalBroken')}
              lang={i18n.language}
              t={t}
            />
            <TrendChart
              title={`${riceLabel(t, { key: 'mc', label: 'MC', group: null })} %`}
              subtitle={`${t('dashboard.riceChart')} · ${t('dashboard.riceChartHint')}`}
              dates={dates}
              series={seriesOf(riceLines)}
              points={d.riceTrend}
              param="mc"
              range={generalRange('RICE', 'mc')}
              lang={i18n.language}
              t={t}
            />
            <TrendChart
              title={`${dryerLabel(t, 'broken', 'Broken')} %`}
              subtitle={`${t('dashboard.dryerChart')} · ${t('dashboard.dryerChartHint')}`}
              dates={dates}
              series={seriesOf(dryerLines)}
              points={d.dryerTrend}
              param="broken"
              range={generalRange('DRYER', 'broken')}
              lang={i18n.language}
              t={t}
            />
            <TrendChart
              title={`${dryerLabel(t, 'mc', 'MC')} %`}
              subtitle={`${t('dashboard.dryerChart')} · ${t('dashboard.dryerChartHint')}`}
              dates={dates}
              series={seriesOf(dryerLines)}
              points={d.dryerTrend}
              param="mc"
              range={generalRange('DRYER', 'mc')}
              lang={i18n.language}
              t={t}
            />
          </div>

          <div className="pf-dash-bottom">
            <FlagsCard d={d} masters={md} t={t} />
            <RecentCard d={d} lang={i18n.language} t={t} />
          </div>
        </>
      )}
    </>
  )
}

function TodayCard({ d, riceLines, dryerLines, canEdit, t }: { d: Dashboard; riceLines: Line[]; dryerLines: Line[]; canEdit: boolean; t: TFunction }) {
  const { can } = useAuth()
  const status = new Map(d.lines.map((l) => [l.lineId, l]))
  const group = (lines: Line[], kind: 'rice' | 'paraboil', label: string, unitWord: 'readings' | 'batches') => {
    return (
      <div className="pf-today__group">
        <div className="pf-today__label">{label}</div>
        <div className="pf-today__lines" style={{ '--pf-today-cols': lines.length } as CSSProperties}>
          {lines.map((line) => {
            const s = status.get(line.id)
            const n = s?.readingsToday ?? 0
            const out = s?.outOfLimitToday ?? 0
            return (
              <Link key={line.id} to={`/${kind}?unit=${line.unitId}&date=${d.today}`} className="pf-today__line" data-state={n === 0 ? 'none' : out > 0 ? 'flag' : 'ok'}>
                <span className="pf-today__code">{line.code}</span>
                <span className="pf-today__count">{n === 0 ? t('dashboard.notYet') : t(`dashboard.${unitWord}`, { count: n })}</span>
                {n > 0 &&
                  (out > 0 ? (
                    <span className="pf-chip pf-chip--flag">{t('dashboard.outToday', { count: out })}</span>
                  ) : (
                    <span className="pf-chip pf-chip--ok">{t('dashboard.allGood')}</span>
                  ))}
              </Link>
            )
          })}
        </div>
      </div>
    )
  }
  return (
    <section className="pf-card pf-today pf-rise-2" aria-labelledby="today-title">
      <header className="pf-card__header">
        <div>
          <h2 id="today-title" className="pf-card__title">
            {t('dashboard.todayTitle')}
          </h2>
          <p className="pf-card__subtitle">{t('dashboard.todaySubtitle')}</p>
        </div>
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            {can('RICE_ENTRY') && (
              <Link to="/rice" className="pf-btn pf-btn--primary pf-btn--md">
                <Icon.sheet aria-hidden /> {t('dashboard.openRice')}
              </Link>
            )}
            {can('PARABOIL_ENTRY') && (
              <Link to="/paraboil" className="pf-btn pf-btn--md">
                <Icon.sheet aria-hidden /> {t('dashboard.openParaboil')}
              </Link>
            )}
          </div>
        )}
      </header>
      <div className="pf-card__body pf-today__body">
        {group(riceLines, 'rice', t('dashboard.riceChart'), 'readings')}
        {group(dryerLines, 'paraboil', t('dashboard.dryerChart'), 'batches')}
      </div>
    </section>
  )
}

function StatTile(props: {
  label: string
  icon: ComponentType<SVGProps<SVGSVGElement>>
  tone?: 'flag' | 'accent' | 'info'
  value: number | null
  previous: number | null
  unit?: string
  better: Better
  days: number
  integer?: boolean
  spark?: Array<number | null>
  meta?: string
  t: TFunction
}) {
  const TileIcon = props.icon
  const show = (v: number) => (props.integer ? Math.round(v).toLocaleString('en-IN') : fmt(v))
  const diff = props.value !== null && props.previous !== null ? props.value - props.previous : null
  const flat = diff === null || Math.abs(diff) < (props.integer ? 0.5 : 0.005)
  const tone = flat || props.better === 'neutral' ? undefined : (diff! < 0) === (props.better === 'lower') ? 'good' : 'bad'
  const DeltaIcon = flat ? Icon.flat : diff! > 0 ? Icon.up : Icon.down
  return (
    <article className="pf-stat" data-tone={props.tone}>
      <span className="pf-stat__icon" aria-hidden>
        <TileIcon />
      </span>
      <h3 className="pf-stat__label">{props.label}</h3>
      <div className="pf-stat__value">
        {props.value === null ? '—' : show(props.value)}
        {props.value !== null && props.unit && <span className="pf-stat__unit">{props.unit}</span>}
      </div>
      <div className="pf-stat__meta">
        {diff !== null ? (
          <>
            <span className="pf-stat__delta" data-tone={tone}>
              <DeltaIcon aria-hidden />
              {flat ? '0' : `${diff > 0 ? '+' : '−'}${show(Math.abs(diff))}`}
            </span>
            <span>{props.t('dashboard.vsPrevious', { count: props.days })}</span>
          </>
        ) : (
          <span>{props.t('dashboard.noPrevious')}</span>
        )}
      </div>
      {props.meta && <div className="pf-stat__meta">{props.meta}</div>}
      {props.spark && <Sparkline values={props.spark} />}
    </article>
  )
}

function FlagsCard({ d, masters, t }: { d: Dashboard; masters: Masters; t: TFunction }) {
  const flags = d.flags.filter((f) => f.count > 0).slice(0, 7)
  const max = Math.max(1, ...flags.map((f) => f.count))
  const label = (type: 'RICE' | 'DRYER', key: string, fallback: string) => {
    if (type === 'RICE') {
      const p = masters.riceParams.find((x) => x.key === key)
      return p ? riceLabel(t, p) : fallback
    }
    return dryerLabel(t, key, fallback)
  }
  return (
    <section className="pf-card" aria-labelledby="flags-title">
      <header className="pf-card__header pf-card__header--plain">
        <div>
          <h2 id="flags-title" className="pf-card__title">
            {t('dashboard.flagsTitle')}
          </h2>
          <p className="pf-card__subtitle">{t('dashboard.flagsHint')}</p>
        </div>
      </header>
      <div className="pf-card__body">
        {flags.length === 0 ? (
          <p className="pf-muted flex items-center gap-2 text-sm">
            <Icon.ok aria-hidden width={16} height={16} /> {t('dashboard.noFlags')}
          </p>
        ) : (
          <ol className="pf-rank">
            {flags.map((f) => (
              <li key={`${f.type}-${f.parameter}`} className="pf-rank__item">
                <span className="pf-rank__label">
                  <span className="pf-rank__type">
                    <Icon.flag aria-hidden />
                  </span>
                  {label(f.type, f.parameter, f.label)}
                </span>
                <span className="pf-rank__bar" aria-hidden>
                  <span style={{ width: `${(f.count / max) * 100}%` }} />
                </span>
                <strong className="pf-rank__value">{f.count}</strong>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  )
}

function RecentCard({ d, lang, t }: { d: Dashboard; lang: string; t: TFunction }) {
  return (
    <section className="pf-card" aria-labelledby="recent-title">
      <header className="pf-card__header pf-card__header--plain">
        <h2 id="recent-title" className="pf-card__title">
          {t('dashboard.recentTitle')}
        </h2>
        <Link to="/reports" className="pf-link text-sm">
          {t('dashboard.allReports')} →
        </Link>
      </header>
      <div className="pf-card__body">
        <ul className="pf-recent">
          {d.recent.slice(0, 6).map((r) => (
            <li key={`${r.type}-${r.id}`}>
              <Link to={`/reports/${slugOf(r.type)}/${r.id}`} className="pf-recent__item">
                <span className="pf-report-link__icon" data-type={r.type}>
                  <Icon.sheet aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="pf-recent__name">
                    {t(`reportType.${r.type}`)}
                    {r.type === 'RICE' && r.shift ? ` · ${t(`shift.${r.shift}`)}` : ''}
                  </span>
                  <span className="pf-recent__date">{formatDate(r.reportDate, lang, 'day')}</span>
                </span>
                {r.outOfLimitCount > 0 && <span className="pf-chip pf-chip--flag">{t('entry.outOfLimit', { count: r.outOfLimitCount })}</span>}
                <StatusChip status={r.status} />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

