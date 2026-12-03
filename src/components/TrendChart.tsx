import type { TFunction } from 'i18next'
import { useMemo } from 'react'
import { CartesianGrid, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatDate } from '../lib/dates'
import { breach, describeRange, fmt, type Range } from '../lib/quality'
import type { TrendPoint } from '../lib/types'
import { Icon } from './icons'

export interface Series {
  code: string
  color: string
}

interface Props {
  title: string
  subtitle: string
  dates: string[]
  series: Series[]
  points: TrendPoint[]
  param: string
  range: Range | null
  lang: string
  t: TFunction
}

const HEIGHT = 248
const MARGIN = { top: 12, right: 44, bottom: 4, left: 0 }
const AXIS_H = 24

interface TipItem {
  dataKey?: string | number
  value?: number | null
  color?: string
  name?: string | number
}

function ChartTooltip(props: { active?: boolean; payload?: TipItem[]; label?: string; lang: string; range: Range | null; t: TFunction }) {
  if (!props.active || !props.payload?.length || !props.label) return null
  const rows = props.payload.filter((p) => p.value !== null && p.value !== undefined)
  if (rows.length === 0) return null
  return (
    <div className="pf-chart-tip">
      <div className="pf-chart-tip__date">{formatDate(props.label, props.lang, 'day')}</div>
      {rows.map((p) => {
        const out = breach(props.range, p.value as number)
        return (
          <div className="pf-chart-tip__row" key={String(p.dataKey)}>
            <span className="pf-chart-tip__key" style={{ background: p.color }} aria-hidden />
            <strong className="pf-num">{fmt(p.value as number)}</strong>
            <span className="pf-chart-tip__name">{p.name}</span>
            {out && (
              <span className="pf-chart-tip__flag" title={props.t(out === 'high' ? 'entry.tipHigh' : 'entry.tipLow', { range: describeRange(props.range) })}>
                <Icon.flag aria-hidden width={12} height={12} />
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
}

/** Daily average of one reading per line, with the acceptable range shaded behind the lines. */
export function TrendChart({ title, subtitle, dates, series, points, param, range, lang, t }: Props) {
  const reduceMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

  const { data, domain, lastIndex, labelled, hasData } = useMemo(() => {
    const value = new Map<string, number>()
    for (const p of points) {
      const v = p.values[param]
      if (v !== null && v !== undefined) value.set(`${p.date}|${p.lineCode}`, v)
    }
    const rows = dates.map((date) => {
      const row: Record<string, string | number | null> = { date }
      for (const s of series) row[s.code] = value.get(`${date}|${s.code}`) ?? null
      return row
    })
    const all = [...value.values()]
    const extra = [range?.min, range?.max].filter((v): v is number => v !== null && v !== undefined)
    let lo = Math.min(...all, ...extra)
    let hi = Math.max(...all, ...extra)
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
      lo = 0
      hi = 10
    }
    const pad = Math.max((hi - lo) * 0.12, 0.25)
    const dom: [number, number] = [Math.max(0, Math.floor((lo - pad) * 2) / 2), Math.ceil((hi + pad) * 2) / 2]

    const last: Record<string, number> = {}
    for (const s of series) {
      for (let i = rows.length - 1; i >= 0; i--)
        if (rows[i][s.code] !== null) {
          last[s.code] = i
          break
        }
    }
    // Direct end-labels only when there are few lines and their ends sit far enough apart; otherwise the
    // legend and tooltip carry the names (labels nudged apart would detach from their lines).
    const plot = HEIGHT - MARGIN.top - MARGIN.bottom - AXIS_H
    const ends = series
      .filter((s) => last[s.code] === rows.length - 1)
      .map((s) => ((rows[rows.length - 1][s.code] as number) - dom[0]) / (dom[1] - dom[0]) * plot)
      .sort((a, b) => a - b)
    const separated = ends.length === series.filter((s) => last[s.code] !== undefined).length && ends.every((y, i) => i === 0 || y - ends[i - 1] >= 14)
    return { data: rows, domain: dom, lastIndex: last, labelled: series.length <= 4 && ends.length > 0 && separated, hasData: all.length > 0 }
  }, [dates, series, points, param, range])

  const band = range ? { y1: range.min ?? domain[0], y2: range.max ?? domain[1] } : null
  const limitText = range ? describeRange(range) : ''
  const valuedDates = data.filter((r) => series.some((s) => r[s.code] !== null)).reverse()

  return (
    <section className="pf-card pf-chart">
      <header className="pf-card__header pf-card__header--plain">
        <div className="min-w-0">
          <h3 className="pf-card__title">{title}</h3>
          <p className="pf-card__subtitle">{subtitle}</p>
        </div>
        {limitText && <span className="pf-chip pf-chip--outline">{t('dashboard.limitRange', { range: limitText })}</span>}
      </header>
      <div className="pf-card__body flex flex-col gap-3">
        <ul className="pf-legend" aria-label={title}>
          {series.map((s) => (
            <li key={s.code} className="pf-legend__item">
              <span className="pf-legend__line" style={{ background: s.color }} aria-hidden />
              {s.code}
            </li>
          ))}
          {band && (
            <li className="pf-legend__item">
              <span className="pf-legend__swatch pf-legend__swatch--band" aria-hidden />
              {t('dashboard.limit')}
            </li>
          )}
        </ul>
        {hasData ? (
          <div style={{ height: HEIGHT }} role="img" aria-label={`${title}. ${subtitle}`}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data} margin={MARGIN}>
                <CartesianGrid vertical={false} stroke="var(--pf-chart-grid)" strokeWidth={1} />
                {band && <ReferenceArea y1={band.y1} y2={band.y2} fill="var(--pf-chart-band)" fillOpacity={1} stroke="none" ifOverflow="hidden" />}
                <XAxis
                  dataKey="date"
                  tickFormatter={(d: string) => formatDate(d, lang, 'short')}
                  tick={{ fill: 'var(--pf-ink-muted)', fontSize: 11 }}
                  axisLine={{ stroke: 'var(--pf-chart-grid)' }}
                  tickLine={false}
                  minTickGap={28}
                  height={AXIS_H}
                />
                <YAxis
                  domain={domain}
                  allowDataOverflow
                  tickFormatter={(v: number) => v.toFixed(1)}
                  tick={{ fill: 'var(--pf-ink-muted)', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={40}
                />
                <Tooltip
                  cursor={{ stroke: 'var(--pf-line-strong)', strokeWidth: 1 }}
                  isAnimationActive={false}
                  content={(p) => (
                    <ChartTooltip active={p.active} payload={p.payload as unknown as TipItem[]} label={p.label as string | undefined} lang={lang} range={range} t={t} />
                  )}
                />
                {series.map((s) => (
                  <Line
                    key={s.code}
                    type="linear"
                    dataKey={s.code}
                    name={s.code}
                    stroke={s.color}
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    connectNulls={false}
                    isAnimationActive={!reduceMotion}
                    animationDuration={600}
                    activeDot={{ r: 5, stroke: 'var(--pf-surface)', strokeWidth: 2, fill: s.color }}
                    dot={(dp: { cx?: number; cy?: number; index?: number }) =>
                      dp.index === lastIndex[s.code] && dp.cx !== undefined && dp.cy !== undefined ? (
                        <circle key={`${s.code}-end`} cx={dp.cx} cy={dp.cy} r={4} fill={s.color} stroke="var(--pf-surface)" strokeWidth={2} />
                      ) : (
                        <g key={`${s.code}-${dp.index}`} />
                      )
                    }
                    label={
                      labelled
                        ? (lp: { x?: number | string; y?: number | string; index?: number }) =>
                            lp.index === data.length - 1 && lp.x !== undefined && lp.y !== undefined ? (
                              <text key={`${s.code}-label`} x={Number(lp.x) + 9} y={Number(lp.y)} dy={4} className="pf-chart-endlabel">
                                {s.code}
                              </text>
                            ) : (
                              <g key={`${s.code}-l${lp.index}`} />
                            )
                        : undefined
                    }
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="pf-chart-empty">{t('dashboard.noData')}</p>
        )}
        {hasData && (
          <details className="pf-chart-table">
            <summary>{t('dashboard.tableView')}</summary>
            <div className="pf-table-wrap mt-2 max-h-72">
              <table className="pf-table pf-table--compact">
                <thead>
                  <tr>
                    <th scope="col">{t('common.date')}</th>
                    {series.map((s) => (
                      <th key={s.code} scope="col" className="pf-table__num">
                        {s.code}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {valuedDates.map((r) => (
                    <tr key={String(r.date)}>
                      <td>{formatDate(String(r.date), lang, 'day')}</td>
                      {series.map((s) => {
                        const v = r[s.code] as number | null
                        const out = breach(range, v)
                        return (
                          <td key={s.code} className="pf-table__num">
                            {v === null ? '—' : fmt(v)}
                            {out && <Icon.flag className="pf-inline-flag" aria-label={t(out === 'high' ? 'entry.tipHigh' : 'entry.tipLow', { range: limitText })} />}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}
      </div>
    </section>
  )
}

/** A 12-point trend for a stat tile: muted line, the latest step and point in the accent colour. */
export function Sparkline({ values }: { values: Array<number | null> }) {
  const pts = values.slice(-12).filter((v): v is number => v !== null)
  if (pts.length < 2) return null
  const lo = Math.min(...pts)
  const hi = Math.max(...pts)
  const span = hi - lo || 1
  const xy = pts.map((v, i) => [(i / (pts.length - 1)) * 100, 28 - ((v - lo) / span) * 24] as const)
  const path = (from: number, to: number) => xy.slice(from, to).map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)},${y.toFixed(2)}`).join(' ')
  const [lx, ly] = xy[xy.length - 1]
  return (
    <div className="pf-stat__spark" aria-hidden>
      <svg viewBox="0 0 100 32" preserveAspectRatio="none">
        <path d={path(0, xy.length - 1)} />
        <path className="pf-stat__spark-now" d={path(xy.length - 2, xy.length)} />
      </svg>
      <span className="pf-stat__spark-dot" style={{ left: `${lx}%`, top: `${(ly / 32) * 100}%` }} />
    </div>
  )
}
