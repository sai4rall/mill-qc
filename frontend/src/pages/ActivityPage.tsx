// Dev admin: what everyone did — sign-ins and every change, with who, when, where and what changed — and the
// rollback of a change (the newest change still in effect on its record).
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Fragment, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { Icon } from '../components/icons'
import { toast } from '../components/toast'
import { ConfirmDialog, Empty, errorMessage, Field, PageHeader, Skeleton, Tip } from '../components/ui'
import { api } from '../lib/api'
import { addDays, formatDateTime, isISODate, todayISO } from '../lib/dates'
import type { Activity, ActivityDetail, Organization } from '../lib/types'

const ROLES = ['DEV_ADMIN', 'SUPPORT', 'ADMIN', 'QC_SUPERVISOR', 'VIEWER', 'SAMPLE_COLLECTOR'] as const
const TARGETS = ['RICE_REPORT', 'DRYER_REPORT', 'USER', 'UNIT', 'LINE', 'LOOKUP', 'LIMIT', 'ORG', 'SCREEN_RULE', 'SAMPLE', 'SESSION'] as const
const ACTIONS = ['LOGIN', 'LOGOUT', 'AUTO_LOGOUT', 'LOGIN_BLOCKED', 'SESSION_END', 'SAVE', 'SUBMIT', 'REOPEN', 'DELETE', 'CREATE', 'UPDATE', 'RESET_PASSWORD', 'CHANGE_PASSWORD', 'COLLECT', 'LAB_SUBMIT', 'ROLLBACK'] as const

export default function ActivityPage() {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const [search, setSearch] = useSearchParams()
  const today = todayISO()
  const to = isISODate(search.get('to')) ? search.get('to')! : today
  const from = isISODate(search.get('from')) ? search.get('from')! : addDays(to, -6)
  const orgId = Number(search.get('org')) || null
  const role = search.get('role') ?? ''
  const actor = search.get('actor') ?? ''
  const targetType = search.get('target') ?? ''
  const action = search.get('action') ?? ''

  const orgs = useQuery({ queryKey: ['dev-orgs'], queryFn: () => api.get<Organization[]>('/dev/orgs') })
  const log = useQuery({
    queryKey: ['dev-activity', { from, to, orgId, role, actor, targetType, action }],
    queryFn: ({ signal }) => api.get<Activity[]>('/dev/activity', { from, to, orgId, role, actor, targetType, action, limit: 500 }, signal),
    placeholderData: keepPreviousData,
  })
  const [open, setOpen] = useState<number | null>(null)
  const [confirm, setConfirm] = useState<Activity | null>(null)
  const rollback = useMutation({
    mutationFn: (a: Activity) => api.post<Activity>(`/dev/activity/${a.id}/rollback`),
    onSuccess: () => {
      toast.ok(t('activity.rolledBack'))
      setConfirm(null)
      void queryClient.invalidateQueries({ queryKey: ['dev-activity'] })
      void queryClient.invalidateQueries({ queryKey: ['dev-users'] })
      void queryClient.invalidateQueries({ queryKey: ['dev-orgs'] })
    },
    onError: (err) => {
      setConfirm(null)
      toast.error(errorMessage(err, t))
    },
  })

  function set(changes: Record<string, string | null>) {
    const p = new URLSearchParams(search)
    for (const [k, v] of Object.entries(changes)) {
      if (!v) p.delete(k)
      else p.set(k, v)
    }
    setSearch(p, { replace: true })
  }

  const rows = log.data ?? []
  const changes = rows.filter((r) => r.targetType !== 'SESSION').length
  const signIns = rows.length - changes

  return (
    <>
      <PageHeader eyebrow={t('orgs.eyebrow')} title={t('activity.title')} description={t('activity.subtitle')} />

      <div className="pf-filters" role="search">
        <div className="pf-filters__group">
          <Field label={t('common.from')} htmlFor="act-from">
            <input id="act-from" type="date" className="pf-input w-[8.75rem]" value={from} max={today} onChange={(e) => set({ from: e.target.value })} />
          </Field>
          <Field label={t('common.to')} htmlFor="act-to">
            <input id="act-to" type="date" className="pf-input w-[8.75rem]" value={to} max={today} onChange={(e) => set({ to: e.target.value })} />
          </Field>
          <Field label={t('orgs.name')} htmlFor="act-org">
            <select id="act-org" className="pf-select w-48" value={orgId ?? ''} onChange={(e) => set({ org: e.target.value })}>
              <option value="">{t('activity.everywhere')}</option>
              {(orgs.data ?? []).map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('settings.role')} htmlFor="act-role">
            <select id="act-role" className="pf-select w-40" value={role} onChange={(e) => set({ role: e.target.value })}>
              <option value="">{t('activity.anyone')}</option>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {t(`roles.${r}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('settings.username')} htmlFor="act-actor">
            <input id="act-actor" className="pf-input w-36" defaultValue={actor} placeholder={t('activity.anyone')} onBlur={(e) => set({ actor: e.target.value.trim() })} onKeyDown={(e) => e.key === 'Enter' && set({ actor: (e.target as HTMLInputElement).value.trim() })} />
          </Field>
          <Field label={t('activity.what')} htmlFor="act-target">
            <select id="act-target" className="pf-select w-40" value={targetType} onChange={(e) => set({ target: e.target.value })}>
              <option value="">{t('activity.anything')}</option>
              {TARGETS.map((x) => (
                <option key={x} value={x}>
                  {t(`activity.target.${x}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('activity.action')} htmlFor="act-action">
            <select id="act-action" className="pf-select w-40" value={action} onChange={(e) => set({ action: e.target.value })}>
              <option value="">{t('activity.anything')}</option>
              {ACTIONS.map((x) => (
                <option key={x} value={x}>
                  {t(`activity.act.${x}`)}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </div>

      {log.isError ? (
        <div className="pf-card">
          <Empty icon={Icon.error} title={t('errors.loadFailed')} text={errorMessage(log.error, t)} />
        </div>
      ) : !log.data ? (
        <Skeleton style={{ height: '20rem', borderRadius: 'var(--pf-radius-card)' }} />
      ) : rows.length === 0 ? (
        <div className="pf-card">
          <Empty icon={Icon.activity} title={t('activity.none')} />
        </div>
      ) : (
        <section className="flex flex-col gap-3" aria-busy={log.isFetching}>
          <p className="pf-muted text-[length:var(--pf-text-sm)]">{t('activity.summary', { changes, signIns })}</p>
          <div className="pf-table-wrap">
            <table className="pf-table pf-table--activity">
              <thead>
                <tr>
                  <th scope="col">{t('activity.when')}</th>
                  <th scope="col">{t('activity.who')}</th>
                  <th scope="col">{t('orgs.name')}</th>
                  <th scope="col">{t('activity.action')}</th>
                  <th scope="col">{t('activity.whatHappened')}</th>
                  <th scope="col" className="pf-table__actions">
                    <span className="pf-sr-only">{t('common.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((a) => (
                  <Fragment key={a.id}>
                    <tr className={a.rolledBackAt ? 'pf-activity--undone' : undefined}>
                      <td className="whitespace-nowrap">
                        <div>{formatDateTime(a.at, i18n.language)}</div>
                        <div className="pf-muted text-xs">#{a.id}</div>
                      </td>
                      <td>
                        <div className="font-semibold">{a.actor}</div>
                        <div className="pf-muted text-xs">
                          {t(`roles.${a.actorRole}`)}
                          {a.ip ? ` · ${a.ip}` : ''}
                        </div>
                      </td>
                      <td>{a.orgName ?? <span className="pf-muted">{t('people.platform')}</span>}</td>
                      <td>
                        <span className="pf-chip" data-act={a.action}>
                          {t(`activity.act.${a.action}`, { defaultValue: a.action })}
                        </span>
                      </td>
                      <td>
                        <div>{a.summary}</div>
                        {a.rolledBackAt && (
                          <div className="pf-muted text-xs">{t('activity.undoneBy', { name: a.rolledBackBy, time: formatDateTime(a.rolledBackAt, i18n.language) })}</div>
                        )}
                      </td>
                      <td className="pf-table__actions">
                        <div className="pf-row-actions">
                          {a.targetType !== 'SESSION' && (
                            <button type="button" className="pf-btn pf-btn--sm" aria-expanded={open === a.id} onClick={() => setOpen(open === a.id ? null : a.id)}>
                              <Icon.show aria-hidden /> {t('activity.details')}
                            </button>
                          )}
                          {a.targetType !== 'SESSION' &&
                            a.action !== 'ROLLBACK' &&
                            (a.canRollBack ? (
                              <button type="button" className="pf-btn pf-btn--sm pf-btn--danger-text" onClick={() => setConfirm(a)}>
                                <Icon.reopen aria-hidden /> {t('activity.rollBack')}
                              </button>
                            ) : (
                              <Tip content={a.whyNot ?? ''}>
                                <span className="pf-btn pf-btn--sm" aria-disabled="true" tabIndex={0}>
                                  <Icon.reopen aria-hidden /> {t('activity.rollBack')}
                                </span>
                              </Tip>
                            ))}
                        </div>
                      </td>
                    </tr>
                    {open === a.id && (
                      <tr className="pf-table__detail">
                        <td colSpan={6}>
                          <ChangeDetail id={a.id} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={t('activity.confirmTitle')}
        body={confirm ? t('activity.confirmBody', { what: confirm.summary, who: confirm.actor }) : ''}
        confirmLabel={t('activity.rollBack')}
        tone="danger"
        icon={Icon.reopen}
        busy={rollback.isPending}
        onConfirm={() => confirm && rollback.mutate(confirm)}
      />
    </>
  )
}

/** Before and after, field by field (reports: the readings that changed). */
function ChangeDetail({ id }: { id: number }) {
  const { t } = useTranslation()
  const detail = useQuery({ queryKey: ['dev-activity-detail', id], queryFn: () => api.get<ActivityDetail>(`/dev/activity/${id}`) })
  if (detail.isError) return <p className="pf-field__error">{errorMessage(detail.error, t)}</p>
  if (!detail.data) return <Skeleton style={{ height: '4rem' }} />
  const diffs = diff(detail.data.before, detail.data.after)
  return (
    <div className="pf-change">
      {detail.data.before === null && <p className="pf-muted">{t('activity.wasNew')}</p>}
      {detail.data.after === null && <p className="pf-muted">{t('activity.wasRemoved')}</p>}
      {diffs.length === 0 ? (
        <p className="pf-muted">{t('activity.noFieldChanges')}</p>
      ) : (
        <table className="pf-daytable pf-change__table">
          <thead>
            <tr>
              <th>{t('activity.field')}</th>
              <th>{t('activity.before')}</th>
              <th>{t('activity.after')}</th>
            </tr>
          </thead>
          <tbody>
            {diffs.slice(0, 200).map((d) => (
              <tr key={d.path}>
                <th scope="row">{d.path}</th>
                <td>{d.before}</td>
                <td>{d.after}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {diffs.length > 200 && <p className="pf-muted">{t('activity.more', { count: diffs.length - 200 })}</p>}
    </div>
  )
}

const SKIP = new Set(['averages', 'audit', 'outOfLimitCount', 'unitName', 'lineCode', 'processLabel', 'defectLabel', 'id'])

/** Flattens both snapshots and lists the leaves that differ ("lines.RM-1.readings.09:00.mc: 13.10 → 13.20"). */
function diff(before: unknown, after: unknown): Array<{ path: string; before: string; after: string }> {
  const a = flatten(before)
  const b = flatten(after)
  const keys = [...new Set([...a.keys(), ...b.keys()])].sort()
  return keys.filter((k) => a.get(k) !== b.get(k)).map((k) => ({ path: k, before: a.get(k) ?? '—', after: b.get(k) ?? '—' }))
}

function flatten(value: unknown, prefix = '', out = new Map<string, string>()): Map<string, string> {
  if (value === null || value === undefined) return out
  if (Array.isArray(value)) {
    value.forEach((v, i) => {
      const o = v as Record<string, unknown> | null
      // Name list items by what identifies them on the sheet, not by position.
      const label = o && typeof o === 'object' ? (o.lineCode ?? o.time ?? o.serialNo ?? o.lineId ?? i) : i
      flatten(v, `${prefix}${prefix ? '.' : ''}${String(label)}`, out)
    })
    return out
  }
  if (typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SKIP.has(k)) continue
      flatten(v, `${prefix}${prefix ? '.' : ''}${k}`, out)
    }
    return out
  }
  out.set(prefix, String(value))
  return out
}
