// Accounts of an organization (Settings → Users, and the dev admin's Organizations page).
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { TFunction } from 'i18next'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../auth/auth'
import { ApiError, type api } from '../lib/api'
import { accept, checkPerson, checkUsername, PERSON_CHARS, USERNAME_CHARS } from '../lib/validation'
import { formatDateTime } from '../lib/dates'
import type { AdminUser, Role, UserWithPassword } from '../lib/types'
import { Icon } from './icons'
import { PasswordReveal } from './PasswordReveal'
import { toast } from './toast'
import { ConfirmDialog, Empty, errorMessage, Field, Modal, Segmented, Skeleton, Spinner, Switch } from './ui'

const ROLES: Role[] = ['ADMIN', 'QC_SUPERVISOR', 'VIEWER', 'SAMPLE_COLLECTOR']

type Client = Pick<typeof api, 'get' | 'post' | 'put' | 'del'>

/**
 * The accounts of one organization: add, edit, reset password, delete. `client` is the API for that organization
 * (the dev admin's Organizations page passes one for an organization it has not opened).
 */
export function UserManager(props: { client: Client; queryKey: unknown[]; title: string; subtitle?: string; roles?: Role[]; newRole?: Role; compact?: boolean; resetOnly?: boolean }) {
  const { t, i18n } = useTranslation()
  const { client, queryKey } = props
  const { user: me, isDev } = useAuth()
  // Only a dev admin makes or changes admins; an organization's admin manages QC supervisors and viewers.
  const roles = (props.roles ?? ROLES).filter((r) => isDev || r !== 'ADMIN')
  const isSupportUser = me?.role === 'SUPPORT'
  const canManage = (u: AdminUser) => isDev || u.role !== 'ADMIN'
  const canReset = (u: AdminUser) => me?.id !== u.id && (isDev || isSupportUser || u.role !== 'ADMIN')
  const queryClient = useQueryClient()
  const users = useQuery({ queryKey, queryFn: () => client.get<AdminUser[]>('/admin/users') })
  const [editing, setEditing] = useState<AdminUser | 'new' | null>(null)
  const [resetting, setResetting] = useState<AdminUser | null>(null)
  const [deleting, setDeleting] = useState<AdminUser | null>(null)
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

  return (
    <section className={props.compact ? 'pf-user-manager' : 'pf-card'}>
      <header className="pf-card__header">
        <div>
          <h2 className="pf-card__title">{props.title}</h2>
          {props.subtitle && <p className="pf-card__subtitle">{props.subtitle}</p>}
        </div>
        {!props.resetOnly && (
          <button type="button" className="pf-btn pf-btn--primary pf-btn--sm" onClick={() => setEditing('new')}>
            <Icon.addUser aria-hidden /> {t('settings.addUser')}
          </button>
        )}
      </header>
      <div className="overflow-x-auto">
        <table className="pf-table">
          <thead>
            <tr>
              <th scope="col">{t('settings.fullName')}</th>
              <th scope="col">{t('settings.role')}</th>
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
            {users.data.map((u) => (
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
                    {!props.resetOnly && !canManage(u) && me?.id !== u.id && <span className="pf-muted text-xs">{t('settings.adminByDev')}</span>}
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

function UserDialog({ user, onClose, onCreated, onSaved, t, client, queryKey, roles, newRole, self }: { user: AdminUser | null; onClose: () => void; onCreated: (res: UserWithPassword) => void; onSaved: () => void; t: TFunction; client: Client; queryKey: unknown[]; roles: Role[]; newRole?: Role; self: boolean }) {
  const queryClient = useQueryClient()
  const [username, setUsername] = useState(user?.username ?? '')
  const [fullName, setFullName] = useState(user?.fullName ?? '')
  const [role, setRole] = useState<Role>(user?.role ?? (newRole && roles.includes(newRole) ? newRole : roles.includes('QC_SUPERVISOR') ? 'QC_SUPERVISOR' : roles[0]))
  const [active, setActive] = useState(user?.active ?? true)
  const [error, setError] = useState<string | null>(null)
  const [fields, setFields] = useState<{ username?: string | null; fullName?: string | null }>({})
  // Your own role and switch cannot be changed (another admin or a dev admin does that).
  const roleLocked = self || (!!user && !roles.includes(user.role))
  const save = useMutation({
    mutationFn: async () => {
      if (user) {
        await client.put<AdminUser>(`/admin/users/${user.id}`, { fullName: fullName.trim(), role, active })
        return null
      }
      return client.post<UserWithPassword>('/admin/users', { username: username.trim(), fullName: fullName.trim(), role })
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
    setError(null)
    if (next.username || next.fullName) return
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
            maxLength={50}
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
            maxLength={100}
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
