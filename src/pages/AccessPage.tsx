// Dev admin: switch screens on or off for a whole role, or for one user (a user's own switch wins over the role's).
// A switch only takes a screen away — what a role may do on a screen is still decided by the role.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../components/icons'
import { toast } from '../components/toast'
import { Empty, errorMessage, Field, PageHeader, Segmented, Skeleton, Switch } from '../components/ui'
import { api } from '../lib/api'
import type { AccessOverview, EffectiveAccess, PlatformUser, Role, Screen } from '../lib/types'

const ROLES: Role[] = ['SUPPORT', 'ADMIN', 'QC_SUPERVISOR', 'VIEWER', 'SAMPLE_COLLECTOR']
const OVERVIEW = ['dev-access']

export default function AccessPage() {
  const { t } = useTranslation()
  const overview = useQuery({ queryKey: OVERVIEW, queryFn: () => api.get<AccessOverview>('/dev/access') })
  const [userId, setUserId] = useState<number | null>(null)

  return (
    <>
      <PageHeader eyebrow={t('orgs.eyebrow')} title={t('access.title')} description={t('access.subtitle')} />
      {overview.isError ? (
        <div className="pf-card">
          <Empty icon={Icon.error} title={t('errors.loadFailed')} text={errorMessage(overview.error, t)} />
        </div>
      ) : !overview.data ? (
        <Skeleton style={{ height: '18rem', borderRadius: 'var(--pf-radius-card)' }} />
      ) : (
        <>
          <RoleGrid data={overview.data} />
          <UserAccess data={overview.data} userId={userId} onPick={setUserId} />
        </>
      )}
    </>
  )
}

function RoleGrid({ data }: { data: AccessOverview }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const save = useMutation({
    mutationFn: (v: { role: Role; screen: Screen; on: boolean }) =>
      // Only "off" is stored for a role; switching back on removes the switch (the role's normal rights).
      api.put<AccessOverview>(`/dev/access/roles/${v.role}`, { screen: v.screen, enabled: v.on ? null : false }),
    onSuccess: (res, v) => {
      queryClient.setQueryData(OVERVIEW, res)
      void queryClient.invalidateQueries({ queryKey: ['dev-access-user'] })
      toast.ok(t(v.on ? 'access.onForRole' : 'access.offForRole', { screen: t(`access.screen.${v.screen}`), role: t(`roles.${v.role}`) }))
    },
    onError: (err) => toast.error(errorMessage(err, t)),
  })
  return (
    <section className="pf-card" aria-labelledby="roles-title">
      <header className="pf-card__header">
        <div>
          <h2 id="roles-title" className="pf-card__title">
            {t('access.byRole')}
          </h2>
          <p className="pf-card__subtitle">{t('access.byRoleHelp')}</p>
        </div>
      </header>
      <div className="overflow-x-auto">
        <table className="pf-table pf-table--access">
          <thead>
            <tr>
              <th scope="col">{t('access.screenCol')}</th>
              {ROLES.map((r) => (
                <th key={r} scope="col" className="text-center">
                  {t(`roles.${r}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.screens.map((s) => (
              <tr key={s.key}>
                <th scope="row">{t(`access.screen.${s.key}`)}</th>
                {ROLES.map((r) => {
                  if (!s.roles.includes(r))
                    return (
                      <td key={r} className="text-center pf-faint" title={t('access.notForRole')}>
                        —
                      </td>
                    )
                  const on = data.roles[r]?.[s.key] ?? true
                  return (
                    <td key={r} className="text-center">
                      <span className="inline-flex items-center gap-2">
                        <Switch
                          checked={on}
                          disabled={save.isPending}
                          onChange={(next) => save.mutate({ role: r, screen: s.key, on: next })}
                          label={`${t(`access.screen.${s.key}`)} – ${t(`roles.${r}`)}`}
                        />
                        <span className={`text-[length:var(--pf-text-xs)] ${on ? 'pf-muted' : 'pf-access-off'}`}>{on ? t('access.on') : t('access.off')}</span>
                      </span>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="pf-muted px-5 pb-4 pt-3 text-[length:var(--pf-text-xs)]">{t('access.devNote')}</p>
    </section>
  )
}

function UserAccess({ data, userId, onPick }: { data: AccessOverview; userId: number | null; onPick: (id: number | null) => void }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const users = useQuery({ queryKey: ['dev-users'], queryFn: () => api.get<PlatformUser[]>('/dev/users') })
  const [filter, setFilter] = useState('')
  const pickable = useMemo(() => (users.data ?? []).filter((u) => u.role !== 'DEV_ADMIN'), [users.data])
  const q = filter.trim().toLowerCase()
  const matches = q ? pickable.filter((u) => `${u.fullName} ${u.username} ${u.orgName ?? ''}`.toLowerCase().includes(q)) : []
  const withRules = pickable.filter((u) => data.users[String(u.id)] && Object.keys(data.users[String(u.id)]).length > 0)
  const user = pickable.find((u) => u.id === userId) ?? null

  const effective = useQuery({
    queryKey: ['dev-access-user', userId],
    queryFn: () => api.get<EffectiveAccess>(`/dev/access/users/${userId}`),
    enabled: userId !== null,
  })
  const save = useMutation({
    mutationFn: (v: { screen: Screen; enabled: boolean | null }) => api.put<EffectiveAccess>(`/dev/access/users/${userId}`, { screen: v.screen, enabled: v.enabled }),
    onSuccess: (res) => {
      queryClient.setQueryData(['dev-access-user', userId], res)
      void queryClient.invalidateQueries({ queryKey: OVERVIEW })
      toast.ok(t('access.saved'))
    },
    onError: (err) => toast.error(errorMessage(err, t)),
  })

  const own = userId !== null ? data.users[String(userId)] ?? {} : {}
  return (
    <section className="pf-card" aria-labelledby="user-access-title">
      <header className="pf-card__header">
        <div>
          <h2 id="user-access-title" className="pf-card__title">
            {t('access.byUser')}
          </h2>
          <p className="pf-card__subtitle">{t('access.byUserHelp')}</p>
        </div>
      </header>
      <div className="pf-card__body flex flex-col gap-4">
        <div className="flex flex-wrap items-end gap-4">
          <Field label={t('access.findUser')} htmlFor="access-user">
            <input id="access-user" className="pf-input w-80" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={t('people.searchHint')} autoComplete="off" />
          </Field>
          {withRules.length > 0 && (
            <div className="pf-field">
              <span className="pf-field__label">{t('access.withOwn')}</span>
              <div className="flex flex-wrap gap-2">
                {withRules.map((u) => (
                  <button key={u.id} type="button" className={`pf-btn pf-btn--sm ${u.id === userId ? 'pf-btn--primary' : ''}`} onClick={() => onPick(u.id)}>
                    {u.username}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        {matches.length > 0 && (
          <ul className="pf-pick-list">
            {matches.slice(0, 8).map((u) => (
              <li key={u.id}>
                <button
                  type="button"
                  className="pf-pick-list__item"
                  onClick={() => {
                    onPick(u.id)
                    setFilter('')
                  }}
                >
                  <strong>{u.fullName}</strong>
                  <span className="pf-muted">
                    {u.username} · {t(`roles.${u.role}`)} · {u.orgName ?? t('people.platform')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {!user ? (
          <p className="pf-muted text-[length:var(--pf-text-sm)]">{t('access.pickUser')}</p>
        ) : !effective.data ? (
          <Skeleton style={{ height: '12rem' }} />
        ) : (
          <>
            <div className="pf-access-user">
              <strong>{user.fullName}</strong>
              <span className="pf-muted">
                {user.username} · {t(`roles.${user.role}`)} · {user.orgName ?? t('people.platform')}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="pf-table pf-table--access">
                <thead>
                  <tr>
                    <th scope="col">{t('access.screenCol')}</th>
                    <th scope="col">{t('access.roleSays')}</th>
                    <th scope="col">{t('access.thisUser')}</th>
                    <th scope="col">{t('access.result')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.screens.map((s) => {
                    const src = effective.data.source[s.key]
                    if (src === 'NOT_FOR_ROLE')
                      return (
                        <tr key={s.key} className="opacity-60">
                          <th scope="row">{t(`access.screen.${s.key}`)}</th>
                          <td colSpan={3} className="pf-muted">
                            {t('access.notForRole')}
                          </td>
                        </tr>
                      )
                    const roleOn = data.roles[user.role]?.[s.key] ?? true
                    const mine = own[s.key]
                    const value = mine === undefined ? 'ROLE' : mine ? 'ON' : 'OFF'
                    const result = effective.data.screens[s.key]
                    return (
                      <tr key={s.key}>
                        <th scope="row">{t(`access.screen.${s.key}`)}</th>
                        <td className={roleOn ? 'pf-muted' : 'pf-access-off'}>{roleOn ? t('access.on') : t('access.off')}</td>
                        <td>
                          <Segmented
                            size="sm"
                            label={`${t('access.thisUser')}: ${t(`access.screen.${s.key}`)}`}
                            value={value}
                            disabled={save.isPending}
                            onChange={(v) => save.mutate({ screen: s.key, enabled: v === 'ROLE' ? null : v === 'ON' })}
                            options={[
                              { value: 'ROLE', label: t('access.followRole') },
                              { value: 'ON', label: t('access.on') },
                              { value: 'OFF', label: t('access.off') },
                            ]}
                          />
                        </td>
                        <td>{result ? <span className="pf-chip pf-chip--ok">{t('access.canOpen')}</span> : <span className="pf-chip pf-chip--flag">{t('access.cannotOpen')}</span>}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </section>
  )
}
