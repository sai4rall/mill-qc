// Samples: the day's collected samples, and the "Submitted at lab" button for each one not yet handed in; several can be
// ticked and handed in together. A success dialog confirms each hand-in.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/auth'
import { Icon } from '../components/icons'
import { SuccessDialog } from '../components/SuccessDialog'
import { toast } from '../components/toast'
import { ConfirmDialog, DateStepper, Empty, errorMessage, PageHeader, Segmented, Skeleton } from '../components/ui'
import { api, ApiError } from '../lib/api'
import { formatDateTime, todayISO } from '../lib/dates'
import { useMasters } from '../lib/masters'
import type { LabSubmitResult, TruckSample } from '../lib/types'
import { SAMPLES_KEY } from './SampleCollectPage'

type Status = 'ALL' | 'WAITING' | 'AT_LAB'

export default function SamplesPage() {
  const { t, i18n } = useTranslation()
  const { user, can, isDev, isSupport } = useAuth()
  const queryClient = useQueryClient()
  const masters = useMasters()
  const units = masters.data?.units ?? []
  const [date, setDate] = useState(todayISO())
  const [unitId, setUnitId] = useState<number | null>(null)
  const [status, setStatus] = useState<Status>('ALL')
  const [labFor, setLabFor] = useState<TruckSample[] | null>(null)
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [done, setDone] = useState<LabSubmitResult | null>(null)
  const [removing, setRemoving] = useState<TruckSample | null>(null)

  const role = user?.role
  const canMark = role !== 'VIEWER'
  const isAdminLike = role === 'ADMIN' || isDev || isSupport
  const canRemove = (s: TruckSample) =>
    isAdminLike || (!s.labSubmittedAt && (role === 'QC_SUPERVISOR' || (role === 'SAMPLE_COLLECTOR' && s.collectedBy === user?.username)))

  const list = useQuery({
    queryKey: [SAMPLES_KEY, date, unitId],
    queryFn: ({ signal }) => api.background<TruckSample[]>('/samples', { date, unitId }, signal),
    refetchInterval: date === todayISO() ? 30_000 : false,
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey: [SAMPLES_KEY] })

  const lab = useMutation({
    mutationFn: (list: TruckSample[]) => api.post<LabSubmitResult>('/samples/lab', { ids: list.map((s) => s.id) }),
    onSuccess: (res) => {
      setLabFor(null)
      setSelected(new Set())
      if (res.submitted.length) setDone(res)
      else toast.error(t('samples.labNoneNew'))
      void refresh()
    },
    onError: (err) => {
      setLabFor(null)
      toast.error(errorMessage(err, t))
      if (err instanceof ApiError && (err.status === 409 || err.status === 404)) void refresh()
    },
  })
  const remove = useMutation({
    mutationFn: (s: TruckSample) => api.del(`/samples/${s.id}`),
    onSuccess: () => {
      toast.ok(t('samples.removed', { truck: removing?.truckNumber ?? '' }))
      setRemoving(null)
      void refresh()
    },
    onError: (err) => {
      setRemoving(null)
      toast.error(errorMessage(err, t))
      void refresh()
    },
  })

  const all = list.data ?? []
  const shown = all.filter((s) => status === 'ALL' || (status === 'AT_LAB' ? !!s.labSubmittedAt : !s.labSubmittedAt))
  const waiting = all.filter((s) => !s.labSubmittedAt).length
  // Tick boxes: only for samples still waiting for the lab that are on screen now.
  const selectable = canMark ? shown.filter((s) => !s.labSubmittedAt) : []
  const chosen = selectable.filter((s) => selected.has(s.id))
  const allChosen = selectable.length > 0 && chosen.length === selectable.length
  const toggle = (id: number, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })

  return (
    <>
      <PageHeader
        eyebrow={t('nav.samples')}
        title={t('samples.listTitle')}
        description={t('samples.listHelp')}
        actions={
          can('SAMPLE_COLLECTION') && (
            <Link to="/samples/collect" className="pf-btn pf-btn--primary">
              <Icon.truck aria-hidden /> {t('samples.collect')}
            </Link>
          )
        }
      />
      <section className="pf-card">
        <div className="pf-toolbar flex flex-wrap items-end gap-3 p-4">
          <DateStepper label={t('common.date')} value={date} max={todayISO()} onChange={setDate} />
          {units.length > 1 && (
            <label className="pf-field">
              <span className="pf-field__label">{t('samples.unit')}</span>
              <select className="pf-select w-44" value={unitId ?? ''} onChange={(e) => setUnitId(e.target.value ? Number(e.target.value) : null)}>
                <option value="">{t('samples.allUnits')}</option>
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="pf-field">
            <span className="pf-field__label">{t('common.status')}</span>
            <Segmented<Status>
              label={t('common.status')}
              value={status}
              onChange={setStatus}
              options={[
                { value: 'ALL', label: t('samples.all', { count: all.length }) },
                { value: 'WAITING', label: t('samples.filterWaiting', { count: waiting }) },
                { value: 'AT_LAB', label: t('samples.filterAtLab', { count: all.length - waiting }) },
              ]}
            />
          </div>
        </div>
        {list.isError ? (
          <Empty icon={Icon.error} title={t('errors.loadFailed')} text={errorMessage(list.error, t)} />
        ) : !list.data ? (
          <Skeleton style={{ height: '12rem' }} />
        ) : shown.length === 0 ? (
          <Empty icon={Icon.truck} title={t('samples.empty')} />
        ) : (
          <div className="overflow-x-auto">
            <table className="pf-table pf-table--stack">
              <thead>
                <tr>
                  {selectable.length > 0 && (
                    <th scope="col" className="pf-table__select">
                      <label className="pf-check">
                        <input
                          type="checkbox"
                          checked={allChosen}
                          ref={(el) => {
                            if (el) el.indeterminate = chosen.length > 0 && !allChosen
                          }}
                          onChange={(e) => setSelected(e.target.checked ? new Set(selectable.map((s) => s.id)) : new Set())}
                          aria-label={t('samples.selectAll')}
                        />
                      </label>
                    </th>
                  )}
                  <th scope="col">{t('samples.colTruck')}</th>
                  {units.length > 1 && <th scope="col">{t('samples.unit')}</th>}
                  <th scope="col">{t('samples.colCollectedBy')}</th>
                  <th scope="col">{t('samples.colLab')}</th>
                  <th scope="col" className="pf-table__actions">
                    <span className="pf-sr-only">{t('common.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((s) => (
                  <tr key={s.id} aria-selected={selected.has(s.id) && !s.labSubmittedAt ? true : undefined}>
                    {selectable.length > 0 && (
                      <td className="pf-table__select">
                        {!s.labSubmittedAt && (
                          <label className="pf-check">
                            <input type="checkbox" checked={selected.has(s.id)} onChange={(e) => toggle(s.id, e.target.checked)} aria-label={t('samples.selectOne', { truck: s.truckNumber })} />
                          </label>
                        )}
                      </td>
                    )}
                    <td className="pf-stack-head">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="pf-sample-today__truck pf-num">{s.truckNumber}</span>
                        {s.repeatNo > 1 && <span className="pf-chip pf-chip--warn">{t('samples.repeatChip', { n: s.repeatNo })}</span>}
                      </div>
                    </td>
                    {units.length > 1 && <td data-label={t('samples.unit')}>{s.unitName}</td>}
                    <td data-label={t('samples.colCollectedBy')}>
                      <div className="font-semibold">{s.collectedByName}</div>
                      <div className="pf-muted text-xs">
                        {s.collectedBy} · {formatDateTime(s.collectedAt, i18n.language)}
                      </div>
                    </td>
                    <td data-label={t('samples.colLab')} className="pf-stack-action">
                      {s.labSubmittedAt ? (
                        <>
                          <span className="pf-chip pf-chip--ok">
                            <Icon.atLab aria-hidden /> {t('samples.atLab')}
                          </span>
                          <div className="pf-muted text-xs">{t('samples.labBy', { name: s.labSubmittedByName ?? '', time: formatDateTime(s.labSubmittedAt, i18n.language) })}</div>
                        </>
                      ) : canMark ? (
                        <button type="button" className="pf-btn pf-btn--primary pf-btn--sm" onClick={() => setLabFor([s])}>
                          <Icon.atLab aria-hidden /> {t('samples.submitAtLab')}
                        </button>
                      ) : (
                        <span className="pf-chip pf-chip--warn">{t('samples.waiting')}</span>
                      )}
                    </td>
                    <td className="pf-table__actions pf-stack-corner">
                      {canRemove(s) && (
                        <button type="button" className="pf-btn pf-btn--ghost pf-btn--sm pf-btn--danger-text" onClick={() => setRemoving(s)} aria-label={`${t('common.delete')} ${s.truckNumber}`}>
                          <Icon.remove aria-hidden />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {chosen.length > 0 && (
          <div className="pf-bulk-bar" role="region" aria-label={t('samples.selected', { count: chosen.length })}>
            <span className="pf-bulk-bar__count">{t('samples.selected', { count: chosen.length })}</span>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="pf-btn" onClick={() => setSelected(new Set())}>
                {t('samples.clearSelection')}
              </button>
              <button type="button" className="pf-btn pf-btn--primary" onClick={() => setLabFor(chosen)}>
                <Icon.atLab aria-hidden /> {t('samples.submitSelected', { count: chosen.length })}
              </button>
            </div>
          </div>
        )}
      </section>
      <ConfirmDialog
        open={!!labFor}
        onOpenChange={(o) => !o && setLabFor(null)}
        title={
          labFor && labFor.length > 1
            ? t('samples.submitManyTitle', { count: labFor.length })
            : t('samples.submitTitle', { truck: labFor?.[0]?.truckNumber ?? '' })
        }
        body={labFor && labFor.length > 1 ? t('samples.submitManyBody') : t('samples.submitBody')}
        confirmLabel={t('samples.submitAtLab')}
        icon={Icon.atLab}
        busy={lab.isPending}
        onConfirm={() => labFor && lab.mutate(labFor)}
      >
        {labFor && labFor.length > 1 && <p className="pf-num font-semibold">{labFor.map((s) => s.truckNumber).join(', ')}</p>}
      </ConfirmDialog>
      <SuccessDialog
        open={!!done}
        onClose={() => setDone(null)}
        title={t('samples.labDoneTitle')}
        subtitle={done && (done.submitted.length === 1 ? t('samples.doneTruck', { truck: done.submitted[0].truckNumber }) : t('samples.labDoneCount', { count: done.submitted.length }))}
      >
        {done && (
          <>
            {done.submitted.length > 1 && (
              <ul className="pf-num mb-2">
                {done.submitted.map((s) => (
                  <li key={s.id}>{s.truckNumber}</li>
                ))}
              </ul>
            )}
            <dl>
              <div className="pf-success__row">
                <dt>{t('samples.doneTime')}</dt>
                <dd>{formatDateTime(done.submitted[0].labSubmittedAt ?? '', i18n.language)}</dd>
              </div>
              <div className="pf-success__row">
                <dt>{t('samples.doneBy')}</dt>
                <dd>{done.submitted[0].labSubmittedByName}</dd>
              </div>
            </dl>
            {done.alreadyAtLab.length > 0 && <p className="pf-success__note">{t('samples.labAlready', { count: done.alreadyAtLab.length })}</p>}
          </>
        )}
      </SuccessDialog>
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={t('samples.removeTitle', { truck: removing?.truckNumber ?? '' })}
        body={t('samples.removeBody')}
        confirmLabel={t('common.delete')}
        tone="danger"
        icon={Icon.remove}
        busy={remove.isPending}
        onConfirm={() => removing && remove.mutate(removing)}
      />
    </>
  )
}
