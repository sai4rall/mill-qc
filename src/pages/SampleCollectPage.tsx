// Sample collection: type the truck number, press "Collect sample". If the truck was already sampled today the page
// says who collected it and when, and the person may still record theirs.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/auth'
import { Icon } from '../components/icons'
import { SuccessDialog } from '../components/SuccessDialog'
import { Empty, errorMessage, Field, PageHeader, Skeleton, Spinner } from '../components/ui'
import { api, ApiError } from '../lib/api'
import { formatDateTime } from '../lib/dates'
import { useMasters } from '../lib/masters'
import type { EarlierSample, TruckSample } from '../lib/types'
import { accept, checkTruck, TRUCK_CHARS } from '../lib/validation'

export const SAMPLES_KEY = 'samples'

export default function SampleCollectPage() {
  const { t, i18n } = useTranslation()
  const { can } = useAuth()
  const queryClient = useQueryClient()
  const masters = useMasters()
  const units = (masters.data?.units ?? []).filter((u) => u.active)
  const [unitId, setUnitId] = useState<number | null>(null)
  const unit = unitId ?? units[0]?.id ?? null
  const [truck, setTruck] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [earlier, setEarlier] = useState<{ message: string; list: EarlierSample[] } | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const [done, setDone] = useState<TruckSample | null>(null)

  const today = useQuery({
    queryKey: [SAMPLES_KEY, 'today'],
    queryFn: ({ signal }) => api.background<TruckSample[]>('/samples', undefined, signal),
    refetchInterval: 30_000,
  })

  const collect = useMutation({
    mutationFn: (confirmRepeat: boolean) => api.post<TruckSample>('/samples', { unitId: unit, truckNumber: truck.trim(), confirmRepeat }),
    onSuccess: (s) => {
      setDone(s)
      setTruck('')
      setEarlier(null)
      setProblem(null)
      void queryClient.invalidateQueries({ queryKey: [SAMPLES_KEY] })
    },
    onError: (err) => {
      if (err instanceof ApiError && err.code === 'SAMPLE_ALREADY_COLLECTED') {
        setEarlier({ message: err.message, list: (err.data?.earlier as EarlierSample[] | undefined) ?? [] })
        return
      }
      setProblem(errorMessage(err, t))
    },
  })

  function submit(e: FormEvent) {
    e.preventDefault()
    const bad = checkTruck(truck, t)
    setProblem(bad)
    setEarlier(null)
    if (bad || unit === null) return
    collect.mutate(false)
  }

  return (
    <>
      <PageHeader eyebrow={t('nav.samples')} title={t('samples.collectTitle')} description={t('samples.collectHelp')} />
      <div className="pf-samples-collect">
        <section className="pf-card pf-card--pad">
          <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
            {units.length > 1 && (
              <Field label={t('samples.unit')} htmlFor="sample-unit">
                <select id="sample-unit" className="pf-select pf-select--lg" value={unit ?? ''} onChange={(e) => setUnitId(Number(e.target.value))}>
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <Field label={t('samples.truck')} htmlFor="sample-truck" hint={t('samples.truckHint')} error={problem ?? undefined}>
              <div className="pf-input-wrap">
                <Icon.truck aria-hidden />
                <input
                  id="sample-truck"
                  ref={input}
                  className="pf-input pf-input--lg pf-truck-input"
                  value={truck}
                  maxLength={20}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  autoFocus
                  aria-invalid={problem ? true : undefined}
                  placeholder="AP 39 TA 1234"
                  onChange={(e) => {
                    setTruck((p) => accept(e.target.value.toUpperCase(), p, TRUCK_CHARS))
                    setEarlier(null)
                    setProblem(null)
                  }}
                />
              </div>
            </Field>
            {!earlier && (
              <button type="submit" className="pf-btn pf-btn--primary pf-btn--lg pf-btn--block" disabled={collect.isPending || unit === null}>
                {collect.isPending ? <Spinner /> : <Icon.lab aria-hidden />} {t('samples.collect')}
              </button>
            )}
          </form>

          {earlier && (
            <div className="pf-sample-repeat" role="alert">
              <div className="flex items-start gap-3">
                <Icon.warn aria-hidden className="pf-sample-repeat__icon" />
                <div className="min-w-0">
                  <p className="pf-sample-repeat__title">{t('samples.alreadyTitle')}</p>
                  <p>{earlier.message}</p>
                  <ul className="pf-sample-repeat__list">
                    {earlier.list.map((s) => (
                      <li key={s.id}>
                        <strong>{s.collectedByName}</strong> ({s.collectedBy}) · {formatDateTime(s.collectedAt, i18n.language)}
                        {s.unitName ? ` · ${s.unitName}` : ''} ·{' '}
                        {s.submittedAtLab ? <span className="pf-chip pf-chip--ok">{t('samples.atLab')}</span> : <span className="pf-chip pf-chip--warn">{t('samples.waiting')}</span>}
                      </li>
                    ))}
                  </ul>
                  <p className="pf-muted">{t('samples.alreadyQuestion')}</p>
                </div>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  className="pf-btn pf-btn--lg"
                  onClick={() => {
                    setEarlier(null)
                    input.current?.focus()
                  }}
                >
                  {t('common.cancel')}
                </button>
                <button type="button" className="pf-btn pf-btn--primary pf-btn--lg" disabled={collect.isPending} onClick={() => collect.mutate(true)}>
                  {collect.isPending && <Spinner />} {t('samples.collectAgain')}
                </button>
              </div>
            </div>
          )}
        </section>

        <section className="pf-card">
          <header className="pf-card__header">
            <div>
              <h2 className="pf-card__title">{t('samples.todayTitle')}</h2>
              <p className="pf-card__subtitle">{t('samples.todayCount', { count: today.data?.length ?? 0 })}</p>
            </div>
            {can('SAMPLES') && (
              <Link to="/samples" className="pf-btn pf-btn--sm">
                {t('samples.seeAll')}
              </Link>
            )}
          </header>
          {today.isError ? (
            <Empty icon={Icon.error} title={t('errors.loadFailed')} text={errorMessage(today.error, t)} />
          ) : !today.data ? (
            <Skeleton style={{ height: '8rem' }} />
          ) : today.data.length === 0 ? (
            <Empty icon={Icon.truck} title={t('samples.todayEmpty')} />
          ) : (
            <ul className="pf-sample-today">
              {today.data.slice(0, 10).map((s) => (
                <li key={s.id}>
                  <span className="pf-sample-today__truck pf-num">{s.truckNumber}</span>
                  {s.repeatNo > 1 && <span className="pf-chip pf-chip--warn">{t('samples.repeatChip', { n: s.repeatNo })}</span>}
                  <span className="pf-muted min-w-0 truncate">
                    {s.collectedByName} · {formatDateTime(s.collectedAt, i18n.language)}
                  </span>
                  {s.labSubmittedAt ? <span className="pf-chip pf-chip--ok">{t('samples.atLab')}</span> : <span className="pf-chip pf-chip--warn">{t('samples.waiting')}</span>}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <SuccessDialog
        open={!!done}
        onClose={() => {
          setDone(null)
          setTimeout(() => input.current?.focus(), 0) // ready for the next truck
        }}
        title={t('samples.collectedTitle')}
        subtitle={done && t('samples.doneTruck', { truck: done.truckNumber })}
      >
        {done && (
          <dl>
            {units.length > 1 && (
              <div className="pf-success__row">
                <dt>{t('samples.doneUnit')}</dt>
                <dd>{done.unitName}</dd>
              </div>
            )}
            <div className="pf-success__row">
              <dt>{t('samples.doneTime')}</dt>
              <dd>{formatDateTime(done.collectedAt, i18n.language)}</dd>
            </div>
            <div className="pf-success__row">
              <dt>{t('samples.doneBy')}</dt>
              <dd>{done.collectedByName}</dd>
            </div>
            {done.repeatNo > 1 && (
              <div className="pf-success__row">
                <dt>{t('samples.doneSample')}</dt>
                <dd>{t('samples.repeatChip', { n: done.repeatNo })}</dd>
              </div>
            )}
          </dl>
        )}
      </SuccessDialog>
    </>
  )
}
