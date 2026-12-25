// Dev admin: every account in every organization, plus platform staff. Switch anyone off or on, reset a password,
// delete an account, and add support users or other dev admins.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../auth/auth'
import { Icon } from '../components/icons'
import { PasswordReveal } from '../components/PasswordReveal'
import { toast } from '../components/toast'
import { ConfirmDialog, Empty, errorMessage, Field, Modal, PageHeader, Segmented, Skeleton, Spinner, Switch } from '../components/ui'
import { api } from '../lib/api'
import { formatDateTime } from '../lib/dates'
import { accept, checkPerson, checkUsername, fieldError, PERSON_CHARS, PERSON_MAX, USERNAME_CHARS, USERNAME_MAX } from '../lib/validation'
import type { PlatformUser, Role, UserWithPassword } from '../lib/types'

const KEY = ['dev-users']

export default function PeoplePage() {
  const { t, i18n } = useTranslation()
  const { user: me } = useAuth()
  const queryClient = useQueryClient()
  const users = useQuery({ queryKey: KEY, queryFn: () => api.get<PlatformUser[]>('/dev/users') })
  const [filter, setFilter] = useState('')
  const [scope, setScope] = useState<'ALL' | 'STAFF' | 'ORGS'>('ALL')
  const [adding, setAdding] = useState(false)
  const [resetting, setResetting] = useState<PlatformUser | null>(null)
  const [deleting, setDeleting] = useState<PlatformUser | null>(null)
  const [reveal, setReveal] = useState<{ name: string; password: string } | null>(null)

  const refresh = () => void queryClient.invalidateQueries({ queryKey: KEY })
  const toggle = useMutation({
    mutationFn: (u: PlatformUser) => api.put(`/dev/users/${u.id}/active`, { active: !u.active }),
    onSuccess: (_r, u) => {
      toast.ok(u.active ? t('people.switchedOff', { name: u.fullName }) : t('people.switchedOn', { name: u.fullName }))
      refresh()
    },
    onError: (err) => toast.error(errorMessage(err, t)),
  })
  const reset = useMutation({
    mutationFn: (u: PlatformUser) => api.post<UserWithPassword>(`/dev/users/${u.id}/reset-password`),
    onSuccess: (res) => {
      setResetting(null)
      setReveal({ name: res.user.fullName, password: res.generatedPassword })
    },
    onError: (err) => toast.error(errorMessage(err, t)),
  })
  const remove = useMutation({
    mutationFn: (u: PlatformUser) => api.del(`/dev/users/${u.id}`),
    onSuccess: () => {
      toast.ok(t('settings.userDeleted', { name: deleting?.fullName ?? '' }))
      setDeleting(null)
      refresh()
    },
    onError: (err) => {
      setDeleting(null)
      toast.error(errorMessage(err, t))
    },
  })

  const rows = useMemo(() => {
    const q = filter.trim().toLowerCase()
    return (users.data ?? []).filter(
      (u) =>
        (scope === 'ALL' || (scope === 'STAFF' ? u.orgId === null : u.orgId !== null)) &&
        (!q || `${u.fullName} ${u.username} ${u.orgName ?? ''}`.toLowerCase().includes(q)),
    )
  }, [users.data, filter, scope])

  return (
    <>
      <PageHeader
        eyebrow={t('orgs.eyebrow')}
        title={t('people.title')}
        description={t('people.subtitle')}
        actions={
          <button type="button" className="pf-btn pf-btn--primary pf-btn--lg" onClick={() => setAdding(true)}>
            <Icon.addUser aria-hidden /> {t('people.addStaff')}
          </button>
        }
      />
      <div className="pf-filters">
        <div className="pf-filters__group">
          <Field label={t('people.search')} htmlFor="people-q">
            <input id="people-q" className="pf-input w-72" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={t('people.searchHint')} />
          </Field>
          <Segmented
            label={t('people.show')}
            value={scope}
            onChange={setScope}
            options={[
              { value: 'ALL', label: t('reports.allTypes') },
              { value: 'ORGS', label: t('people.orgUsers') },
              { value: 'STAFF', label: t('people.staff') },
            ]}
          />
        </div>
      </div>
      {users.isError ? (
        <div className="pf-card">
          <Empty icon={Icon.error} title={t('errors.loadFailed')} text={errorMessage(users.error, t)} />
        </div>
      ) : !users.data ? (
        <Skeleton style={{ height: '16rem', borderRadius: 'var(--pf-radius-card)' }} />
      ) : (
        <div className="pf-table-wrap">
          <table className="pf-table pf-table--reports">
            <thead>
              <tr>
                <th scope="col">{t('settings.fullName')}</th>
                <th scope="col">{t('orgs.name')}</th>
                <th scope="col">{t('settings.role')}</th>
                <th scope="col">{t('people.signIn')}</th>
                <th scope="col" className="max-lg:hidden">
                  {t('settings.created')}
                </th>
                <th scope="col" className="pf-table__actions">
                  <span className="pf-sr-only">{t('common.actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((u) => (
                <tr key={u.id} className={u.active ? '' : 'opacity-60'}>
                  <td>
                    <div className="font-semibold">
                      {u.fullName} {me?.id === u.id && <span className="pf-chip pf-chip--info ml-1">{t('settings.you')}</span>}
                    </div>
                    <div className="pf-muted pf-num text-xs">{u.username}</div>
                  </td>
                  <td>{u.orgName ?? <span className="pf-muted">{t('people.platform')}</span>}</td>
                  <td>
                    <span className={`pf-chip ${u.role === 'DEV_ADMIN' || u.role === 'ADMIN' ? 'pf-chip--accent' : u.role === 'SUPPORT' ? 'pf-chip--info' : u.role === 'QC_SUPERVISOR' ? 'pf-chip--primary' : ''}`}>{t(`roles.${u.role}`)}</span>
                  </td>
                  <td>
                    <label className="pf-check">
                      <Switch checked={u.active} disabled={me?.id === u.id || toggle.isPending} onChange={() => toggle.mutate(u)} label={`${t('common.active')}: ${u.fullName}`} />
                      <span className="text-[length:var(--pf-text-sm)]">{u.active ? t('common.active') : t('people.off')}</span>
                    </label>
                  </td>
                  <td className="pf-muted max-lg:hidden">{formatDateTime(u.createdAt, i18n.language)}</td>
                  <td className="pf-table__actions">
                    <div className="pf-row-actions">
                      <button type="button" className="pf-btn pf-btn--sm" onClick={() => setResetting(u)}>
                        <Icon.password aria-hidden /> {t('settings.resetPassword')}
                      </button>
                      {me?.id !== u.id && (
                        <button type="button" className="pf-btn pf-btn--sm pf-btn--danger-text" onClick={() => setDeleting(u)}>
                          <Icon.remove aria-hidden /> {t('common.delete')}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {adding && (
        <AddStaffDialog
          onClose={() => setAdding(false)}
          onCreated={(res) => {
            setAdding(false)
            refresh()
            setReveal({ name: res.user.fullName, password: res.generatedPassword })
          }}
        />
      )}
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
      {reveal && <PasswordReveal name={reveal.name} password={reveal.password} onClose={() => setReveal(null)} t={t} />}
    </>
  )
}

function AddStaffDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (res: UserWithPassword) => void }) {
  const { t } = useTranslation()
  const [username, setUsername] = useState('')
  const [fullName, setFullName] = useState('')
  const [role, setRole] = useState<Role>('SUPPORT')
  const [error, setError] = useState<string | null>(null)
  const save = useMutation({
    mutationFn: () => api.post<UserWithPassword>('/dev/staff', { username: username.trim(), fullName: fullName.trim(), role }),
    onSuccess: onCreated,
    onError: (err) => setError(errorMessage(err, t)),
  })
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={t('people.addStaff')}
      description={t('people.addStaffHelp')}
      icon={Icon.addUser}
      footer={
        <>
          <button type="button" className="pf-btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button type="submit" form="staff-form" className="pf-btn pf-btn--primary" disabled={save.isPending}>
            {save.isPending && <Spinner />} {t('common.save')}
          </button>
        </>
      }
    >
      <form
        id="staff-form"
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          const problem = fieldError(t('settings.username'), checkUsername(username, t)) ?? fieldError(t('settings.fullName'), checkPerson(fullName, t))
          setError(problem)
          if (!problem) save.mutate()
        }}
      >
        <Field label={t('settings.username')} hint={t('settings.usernameHint')} htmlFor="staff-user">
          <input id="staff-user" className="pf-input pf-num" value={username} onChange={(e) => setUsername((p) => accept(e.target.value.toLowerCase().trim(), p, USERNAME_CHARS))} required maxLength={USERNAME_MAX} autoComplete="off" autoFocus />
        </Field>
        <Field label={t('settings.fullName')} htmlFor="staff-name">
          <input id="staff-name" className="pf-input" value={fullName} onChange={(e) => setFullName((p) => accept(e.target.value, p, PERSON_CHARS))} required maxLength={PERSON_MAX} />
        </Field>
        <div className="pf-field">
          <span className="pf-field__label">{t('settings.role')}</span>
          <Segmented<Role>
            label={t('settings.role')}
            value={role}
            onChange={setRole}
            options={[
              { value: 'SUPPORT', label: t('roles.SUPPORT') },
              { value: 'DEV_ADMIN', label: t('roles.DEV_ADMIN') },
            ]}
          />
          <span className="pf-field__hint">{role === 'SUPPORT' ? t('people.supportHelp') : t('people.devHelp')}</span>
        </div>
        {error && (
          <p className="pf-field__error" role="alert">
            {error}
          </p>
        )}
      </form>
    </Modal>
  )
}
