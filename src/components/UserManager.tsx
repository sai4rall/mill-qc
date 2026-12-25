// Accounts of an organization (Settings → Users, and the dev admin's Organizations page).
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { TFunction } from 'i18next'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../auth/auth'
import { ApiError, type api } from '../lib/api'
import { accept, checkPerson, checkUsername, PERSON_CHARS, PERSON_MAX, USERNAME_CHARS, USERNAME_MAX } from '../lib/validation'
import { formatDateTime } from '../lib/dates'
import { assignableRoles, checkAssignment, describeAssignment, isLimitedRole, rank, sortLines } from '../lib/assignment'
import type { AdminUser, Masters, Role, UserWithPassword } from '../lib/types'
import { Icon } from './icons'
import { PasswordReveal } from './PasswordReveal'
import { toast } from './toast'
import { ConfirmDialog, Empty, errorMessage, Field, Modal, Segmented, Skeleton, Spinner, Switch } from './ui'

type Client = Pick<typeof api, 'get' | 'post' | 'put' | 'del'>

/**
 * The accounts of one organization: add, edit, reset password, delete. `client` is the API for that organization
 * (the dev admin's Organizations page passes one for an organization it has not opened).
 */
export function UserManager(props: { client: Client; queryKey: unknown[]; title: string; subtitle?: string; roles?: Role[]; newRole?: Role; compact?: boolean; resetOnly?: boolean }) {
  const { t, i18n } = useTranslation()
  const { client, queryKey } = props
  const { user: me } = useAuth()
  // Everyone manages only the roles below their own: dev admin > support > admin > QC supervisor / viewer / sample collector.
  const allowed = assignableRoles(me?.role)
  const roles = props.roles ? props.roles.filter((r) => allowed.includes(r)) : allowed
  const canManage = (u: AdminUser) => rank(u.role) < rank(me?.role)
  const canReset = (u: AdminUser) => me?.id !== u.id && canManage(u)
  const queryClient = useQueryClient()
  const users = useQuery({ queryKey, queryFn: () => client.get<AdminUser[]>('/admin/users') })
  // The organization's units and lines (also for an organization the dev admin has not opened).
  const masters = useQuery({ queryKey: [...queryKey, 'masters'], queryFn: () => client.get<Masters>('/masters') })
  const [editing, setEditing] = useState<AdminUser | 'new' | null>(null)
  const [resetting, setResetting] = useState<AdminUser | null>(null)
  const [deleting, setDeleting] = useState<AdminUser | null>(null)
  // Switched-off accounts are left out unless asked for.
  const [showInactive, setShowInactive] = useState(false)
  const remove = useMutation({
    mutationFn: (u: AdminUser) => client.del(`/admin/users/${u.id}`),
    onSuccess: () => {
      toast.ok(t('settings.userDeleted', { name: deleting?.fullName ?? '' }))
      setDeleting(null)
      void queryClient.invalidateQueries({ queryKey })
    },
    onError: (err) => {
      setDeleting(null)
      toast.error(errorMessage(err, t))
    },
  })
  const [password, setPassword] = useState<{ name: string; password: string } | null>(null)
  const reset = useMutation({
    mutationFn: (u: AdminUser) => client.post<UserWithPassword>(`/admin/users/${u.id}/reset-password`),
    onSuccess: (res) => {
      setResetting(null)
      setPassword({ name: res.user.fullName, password: res.generatedPassword })
    },
    onError: (err) => toast.error(errorMessage(err, t)),
  })

  if (users.isError) return <Empty icon={Icon.error} title={t('errors.loadFailed')} text={errorMessage(users.error, t)} />
  if (!users.data) return <Skeleton style={{ height: '16rem', borderRadius: 'var(--pf-radius-card)' }} />

  const inactiveCount = users.data.filter((u) => !u.active).length
  const shown = showInactive ? users.data : users.data.filter((u) => u.active)

  return (
    <section className={props.compact ? 'pf-user-manager' : 'pf-card'}>
      <header className="pf-card__header">
        <div>
          <h2 className="pf-card__title">{props.title}</h2>
          {props.subtitle && <p className="pf-card__subtitle">{props.subtitle}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex cursor-pointer items-center gap-2">
            <Switch checked={showInactive} onChange={setShowInactive} label={t('settings.showInactive', { count: inactiveCount })} />
            <span className="text-sm">{t('settings.showInactive', { count: inactiveCount })}</span>
          </label>
          {!props.resetOnly && (
            <button type="button" className="pf-btn pf-btn--primary pf-btn--sm" onClick={() => setEditing('new')}>
              <Icon.addUser aria-hidden /> {t('settings.addUser')}
            </button>
          )}
        </div>
      </header>
      <div className="overflow-x-auto">
        <table className="pf-table">
          <thead>
            <tr>
              <th scope="col">{t('settings.fullName')}</th>
              <th scope="col">{t('settings.role')}</th>
              <th scope="col">{t('assign.worksIn')}</th>
              <th scope="col">{t('common.status')}</th>
              <th scope="col" className="max-md:hidden">
                {t('settings.created')}
              </th>
              <th scope="col" className="pf-table__actions">
                <span className="pf-sr-only">{t('common.actions')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr>
                <td colSpan={6} className="pf-muted text-center">
                  {t('settings.noActiveUsers')}
                </td>
              </tr>
            )}
            {shown.map((u) => (
              <tr key={u.id} className={u.active ? '' : 'opacity-60'}>
                <td>
                  <div className="flex items-center gap-3">
                    <span className="pf-avatar pf-avatar--sm" aria-hidden>
                      {initials(u.fullName)}
                    </span>
                    <div>
                      <div className="font-semibold">
                        {u.fullName} {me?.id === u.id && <span className="pf-chip pf-chip--info ml-1">{t('settings.you')}</span>}
                      </div>
                      <div className="pf-muted pf-num text-xs">{u.username}</div>
                    </div>
                  </div>
                </td>
                <td>
                  <span className={`pf-chip ${u.role === 'ADMIN' ? 'pf-chip--accent' : u.role === 'QC_SUPERVISOR' ? 'pf-chip--primary' : ''}`}>{t(`roles.${u.role}`)}</span>
                </td>
                <td className={isLimitedRole(u.role) && u.unitId === null ? 'pf-muted' : ''}>
                  {describeAssignment(u, masters.data, t)}
                  {isLimitedRole(u.role) && u.unitId === null && <div className="text-xs">{t('assign.notAssigned')}</div>}
                </td>
                <td>{u.active ? <span className="pf-chip pf-chip--ok">{t('common.active')}</span> : <span className="pf-chip">{t('common.inactive')}</span>}</td>
                <td className="pf-muted max-md:hidden">{formatDateTime(u.createdAt, i18n.language)}</td>
                <td className="pf-table__actions">
                  <div className="flex justify-end gap-1">
                    {!props.resetOnly && (canManage(u) || me?.id === u.id) && (
                      <button type="button" className="pf-btn pf-btn--ghost pf-btn--sm" onClick={() => setEditing(u)}>
                        <Icon.edit aria-hidden /> {t('common.edit')}
                      </button>
                    )}
                    {canReset(u) && (
                      <button type="button" className="pf-btn pf-btn--ghost pf-btn--sm" onClick={() => setResetting(u)}>
                        <Icon.password aria-hidden /> <span className="max-lg:hidden">{t('settings.resetPassword')}</span>
                      </button>
                    )}
                    {!props.resetOnly && !canManage(u) && me?.id !== u.id && <span className="pf-muted text-xs">{t('settings.aboveYou')}</span>}
                    {!props.resetOnly && me?.id !== u.id && canManage(u) && (
                      <button type="button" className="pf-btn pf-btn--ghost pf-btn--sm pf-btn--danger-text" onClick={() => setDeleting(u)} aria-label={`${t('common.delete')} ${u.fullName}`}>
                        <Icon.remove aria-hidden /> <span className="max-lg:hidden">{t('common.delete')}</span>
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editing && (
        <UserDialog
          user={editing === 'new' ? null : editing}
          client={client}
          queryKey={queryKey}
          roles={roles}
          masters={masters.data}
          newRole={props.newRole}
          self={editing !== 'new' && editing.id === me?.id}
          onClose={() => setEditing(null)}
          onCreated={(res) => {
            setEditing(null)
            setPassword({ name: res.user.fullName, password: res.generatedPassword })
          }}
          onSaved={() => setEditing(null)}
          t={t}
        />
      )}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={t('settings.deleteUserTitle', { name: deleting?.fullName ?? '' })}
        body={t('settings.deleteUserBody')}
        confirmLabel={t('common.delete')}
        tone="danger"
        icon={Icon.remove}
        busy={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
      <ConfirmDialog
        open={!!resetting}
        onOpenChange={(o) => !o && setResetting(null)}
        title={t('settings.resetTitle', { name: resetting?.fullName ?? '' })}
        body={t('settings.resetBody')}
        confirmLabel={t('settings.resetPassword')}
        icon={Icon.password}
        busy={reset.isPending}
        onConfirm={() => resetting && reset.mutate(resetting)}
      />
      {password && (
        <PasswordReveal
          name={password.name}
          password={password.password}
          onClose={() => {
            setPassword(null)
            void queryClient.invalidateQueries({ queryKey })
          }}
          t={t}
        />
      )}
    </section>
  )
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .map((w) => w.replace(/[^\p{L}\p{N}]/gu, ''))
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('')
}

function UserDialog({ user, onClose, onCreated, onSaved, t, client, queryKey, roles, masters, newRole, self }: { user: AdminUser | null; onClose: () => void; onCreated: (res: UserWithPassword) => void; onSaved: () => void; t: TFunction; client: Client; queryKey: unknown[]; roles: Role[]; masters: Masters | undefined; newRole?: Role; self: boolean }) {
  const queryClient = useQueryClient()
  const [username, setUsername] = useState(user?.username ?? '')
  const [fullName, setFullName] = useState(user?.fullName ?? '')
  const [role, setRole] = useState<Role>(user?.role ?? (newRole && roles.includes(newRole) ? newRole : roles.includes('QC_SUPERVISOR') ? 'QC_SUPERVISOR' : roles[0]))
  const [active, setActive] = useState(user?.active ?? true)
  // Where a QC supervisor, viewer or sample collector works. A single unit is picked for them.
  const units = (masters?.units ?? []).filter((u) => u.active || u.id === user?.unitId)
  const [unitId, setUnitId] = useState<number | null>(user?.unitId ?? (units.length === 1 ? units[0].id : null))
  const [allLines, setAllLines] = useState(user?.allLines ?? true)
  const [lineIds, setLineIds] = useState<number[]>(user?.lineIds ?? [])
  const unitLines = sortLines((masters?.lines ?? []).filter((l) => l.unitId === unitId && (l.active || lineIds.includes(l.id))))
  const limited = isLimitedRole(role)
  const [error, setError] = useState<string | null>(null)
  const [fields, setFields] = useState<{ username?: string | null; fullName?: string | null }>({})
  // Your own role and switch cannot be changed (another admin or a dev admin does that).
  const roleLocked = self || (!!user && !roles.includes(user.role))
  const save = useMutation({
    mutationFn: async () => {
      const where = limited ? { unitId, allLines, lineIds: allLines ? [] : lineIds.filter((id) => unitLines.some((l) => l.id === id)) } : {}
      if (user) {
        await client.put<AdminUser>(`/admin/users/${user.id}`, { fullName: fullName.trim(), role, active, ...where })
        return null
      }
      return client.post<UserWithPassword>('/admin/users', { username: username.trim(), fullName: fullName.trim(), role, ...where })
    },
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey })
      toast.ok(t('settings.userSaved'))
      if (res) onCreated(res)
      else onSaved()
    },
    onError: (err) => {
      setError(errorMessage(err, t))
      if (err instanceof ApiError && err.fields) setFields({ username: err.fields.username, fullName: err.fields.fullName })
    },
  })
  const submit = () => {
    const next = { username: user ? null : checkUsername(username, t), fullName: checkPerson(fullName, t) }
    setFields(next)
    const where = checkAssignment(role, unitId, allLines, lineIds.filter((id) => unitLines.some((l) => l.id === id)), t)
    setError(where)
    if (next.username || next.fullName || where) return
    save.mutate()
  }
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={user ? t('settings.editUser') : t('settings.addUser')}
      icon={user ? Icon.users : Icon.addUser}
      footer={
        <>
          <button type="button" className="pf-btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button type="submit" form="user-form" className="pf-btn pf-btn--primary" disabled={save.isPending}>
            {save.isPending && <Spinner />} {t('common.save')}
          </button>
        </>
      }
    >
      <form
        id="user-form"
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <Field label={t('settings.username')} hint={user ? undefined : t('settings.usernameHint')} htmlFor="u-name" error={fields.username ?? undefined}>
          <input
            id="u-name"
            className="pf-input pf-num"
            value={username}
            onChange={(e) => setUsername((prev) => accept(e.target.value.toLowerCase().trim(), prev, USERNAME_CHARS))}
            disabled={!!user}
            required
            maxLength={USERNAME_MAX}
            aria-invalid={fields.username ? true : undefined}
            autoComplete="off"
            autoFocus={!user}
          />
        </Field>
        <Field label={t('settings.fullName')} htmlFor="u-full" hint={t('validation.personHint')} error={fields.fullName ?? undefined}>
          <input
            id="u-full"
            className="pf-input"
            value={fullName}
            onChange={(e) => setFullName((prev) => accept(e.target.value, prev, PERSON_CHARS))}
            required
            maxLength={PERSON_MAX}
            aria-invalid={fields.fullName ? true : undefined}
            autoFocus={!!user}
          />
        </Field>
        <div className="pf-field">
          <span className="pf-field__label">{t('settings.role')}</span>
          {roleLocked && user ? (
            <span className="pf-chip pf-chip--accent self-start">{t(`roles.${user.role}`)}</span>
          ) : (
            <Segmented label={t('settings.role')} value={role} onChange={(v) => setRole(v)} options={roles.map((r) => ({ value: r, label: t(`roles.${r}`) }))} />
          )}
          <span className="pf-field__hint">{roleLocked ? t('settings.roleLocked') : t('settings.roleHelp')}</span>
        </div>
        {limited && (
          <fieldset className="pf-field pf-assign">
            <legend className="pf-field__label">{t('assign.worksIn')}</legend>
            <select
              id="u-unit"
              className="pf-input"
              aria-label={t('assign.unit')}
              value={unitId ?? ''}
              onChange={(e) => {
                setUnitId(e.target.value ? Number(e.target.value) : null)
                setLineIds([])
              }}
            >
              <option value="">{t('assign.pickUnit')}</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
            {unitId !== null && (
              <>
                <Segmented
                  label={t('assign.lines')}
                  value={allLines ? 'ALL' : 'SOME'}
                  onChange={(v) => setAllLines(v === 'ALL')}
                  options={[
                    { value: 'ALL', label: t('assign.wholeUnit') },
                    { value: 'SOME', label: t('assign.someLines') },
                  ]}
                />
                {!allLines &&
                  (unitLines.length === 0 ? (
                    <span className="pf-field__hint">{t('assign.noLines')}</span>
                  ) : (
                    <div className="pf-assign__lines" role="group" aria-label={t('assign.lines')}>
                      {(['RICE', 'DRYER'] as const).map((type) => {
                        const ofType = unitLines.filter((l) => l.lineType === type)
                        if (!ofType.length) return null
                        return (
                          <div key={type} className="pf-assign__group">
                            <span className="pf-assign__group-title">{type === 'RICE' ? t('assign.riceMills') : t('assign.dryerLines')}</span>
                            {ofType.map((l) => (
                              <label key={l.id} className="pf-check">
                                <input
                                  type="checkbox"
                                  checked={lineIds.includes(l.id)}
                                  onChange={(e) => setLineIds((ids) => (e.target.checked ? [...ids, l.id] : ids.filter((x) => x !== l.id)))}
                                />
                                <span className="pf-num">{l.code}</span>
                                {!l.active && <span className="pf-muted text-xs">{t('common.inactive')}</span>}
                              </label>
                            ))}
                          </div>
                        )
                      })}
                    </div>
                  ))}
              </>
            )}
            <span className="pf-field__hint">{allLines || unitId === null ? t('assign.helpUnit') : t('assign.helpLines')}</span>
          </fieldset>
        )}
        {user && !self && (
          <label className="pf-check">
            <Switch checked={active} onChange={setActive} label={t('common.active')} />
            {t('common.active')}
          </label>
        )}
        {error && (
          <p className="pf-field__error" role="alert">
            {error}
          </p>
        )}
      </form>
    </Modal>
  )
}
