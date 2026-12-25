// Organizations (dev admin only): add an organization with its first admin, rename or switch one off, manage its
// admins and users, and open it to work inside it with full admin access.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Fragment, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/auth'
import { Icon } from '../components/icons'
import { PasswordReveal } from '../components/PasswordReveal'
import { toast } from '../components/toast'
import { UserManager } from '../components/UserManager'
import { Empty, errorMessage, Field, Modal, PageHeader, Skeleton, Spinner, Switch } from '../components/ui'
import { api, apiIn } from '../lib/api'
import { formatDate } from '../lib/dates'
import { accept, checkLabel, checkPerson, checkUsername, fieldError, LABEL_CHARS, PERSON_CHARS, PERSON_MAX, USERNAME_CHARS, USERNAME_MAX } from '../lib/validation'
import type { CreatedOrg, Organization } from '../lib/types'

const ORGS_KEY = ['dev-orgs']

export default function OrgsPage() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { org: opened, openOrg, isDev } = useAuth()
  const orgs = useQuery({ queryKey: ORGS_KEY, queryFn: () => api.get<Organization[]>('/dev/orgs') })
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<Organization | null>(null)
  const [managing, setManaging] = useState<number | null>(null)
  const [reveal, setReveal] = useState<{ name: string; password: string } | null>(null)

  function open(o: Organization) {
    openOrg({ id: o.id, name: o.name })
    toast.ok(t('orgs.opened', { name: o.name }))
    navigate('/')
  }

  return (
    <>
      <PageHeader
        eyebrow={isDev ? t('orgs.eyebrow') : t('roles.SUPPORT')}
        title={t('orgs.title')}
        description={isDev ? t('orgs.subtitle') : t('support.orgsHelp')}
        actions={
          isDev ? (
            <button type="button" className="pf-btn pf-btn--primary pf-btn--lg" onClick={() => setAdding(true)}>
              <Icon.add aria-hidden /> {t('orgs.add')}
            </button>
          ) : undefined
        }
      />

      {opened && (
        <div className="pf-alert pf-alert--info">
          <Icon.info aria-hidden />
          <div className="pf-alert__body">{isDev ? t('orgs.workingIn', { name: opened.name }) : t('support.workingIn', { name: opened.name })}</div>
          <button type="button" className="pf-btn pf-btn--sm" onClick={() => openOrg(null)}>
            {t('orgs.leave')}
          </button>
        </div>
      )}

      {orgs.isError ? (
        <div className="pf-card">
          <Empty icon={Icon.error} title={t('errors.loadFailed')} text={errorMessage(orgs.error, t)} />
        </div>
      ) : !orgs.data ? (
        <Skeleton style={{ height: '16rem', borderRadius: 'var(--pf-radius-card)' }} />
      ) : (
        <div className="pf-table-wrap">
          <table className="pf-table pf-table--reports">
            <thead>
              <tr>
                <th scope="col">{t('orgs.name')}</th>
                <th scope="col" className="pf-table__num">
                  {t('orgs.admins')}
                </th>
                <th scope="col" className="pf-table__num">
                  {t('orgs.users')}
                </th>
                <th scope="col" className="pf-table__num">
                  {t('orgs.units')}
                </th>
                <th scope="col">{t('common.status')}</th>
                <th scope="col" className="max-lg:hidden">
                  {t('settings.created')}
                </th>
                <th scope="col" className="pf-table__actions">
                  <span className="pf-sr-only">{t('common.actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {orgs.data.map((o) => (
                <Fragment key={o.id}>
                  <tr className={o.active ? '' : 'opacity-60'}>
                    <td>
                      <strong>{o.name}</strong>
                      {opened?.id === o.id && <span className="pf-chip pf-chip--info ml-2">{t('orgs.open')}</span>}
                    </td>
                    <td className="pf-table__num">{o.admins}</td>
                    <td className="pf-table__num">{o.users}</td>
                    <td className="pf-table__num">{o.units}</td>
                    <td>{o.active ? <span className="pf-chip pf-chip--ok">{t('common.active')}</span> : <span className="pf-chip">{t('orgs.off')}</span>}</td>
                    <td className="pf-muted max-lg:hidden">{o.createdAt ? formatDate(o.createdAt, i18n.language) : '—'}</td>
                    <td className="pf-table__actions">
                      <div className="pf-row-actions">
                        <button type="button" className="pf-btn pf-btn--sm pf-btn--primary" onClick={() => open(o)} disabled={!o.active}>
                          <Icon.forward aria-hidden /> {t('orgs.openBtn')}
                        </button>
                        {isDev && (
                          <button type="button" className="pf-btn pf-btn--sm" aria-expanded={managing === o.id} onClick={() => setManaging(managing === o.id ? null : o.id)}>
                            <Icon.users aria-hidden /> {t('orgs.people')}
                          </button>
                        )}
                        {isDev && (
                          <button type="button" className="pf-btn pf-btn--sm" onClick={() => setEditing(o)}>
                            <Icon.edit aria-hidden /> {t('common.edit')}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                  {managing === o.id && (
                    <tr className="pf-table__detail">
                      <td colSpan={7}>
                        <UserManager
                          client={apiIn(o.id)}
                          queryKey={['dev-org-users', o.id]}
                          title={t('orgs.peopleOf', { name: o.name })}
                          subtitle={t('orgs.peopleHelp')}
                          newRole="ADMIN"
                          compact
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {adding && (
        <AddOrgDialog
          onClose={() => setAdding(false)}
          onCreated={(res) => {
            setAdding(false)
            void queryClient.invalidateQueries({ queryKey: ORGS_KEY })
            setReveal({ name: res.admin.user.fullName, password: res.admin.generatedPassword })
          }}
        />
      )}
      {editing && <EditOrgDialog org={editing} onClose={() => setEditing(null)} onSaved={(o) => opened?.id === o.id && openOrg({ id: o.id, name: o.name })} />}
      {reveal && <PasswordReveal name={reveal.name} password={reveal.password} onClose={() => setReveal(null)} t={t} />}
    </>
  )
}

function AddOrgDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (res: CreatedOrg) => void }) {
  const { t } = useTranslation()
  const [name, setName] = useState('')
  const [firstUnit, setFirstUnit] = useState('Unit 1')
  const [adminUsername, setAdminUsername] = useState('')
  const [adminFullName, setAdminFullName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const save = useMutation({
    mutationFn: () => api.post<CreatedOrg>('/dev/orgs', { name: name.trim(), firstUnit: firstUnit.trim(), adminUsername: adminUsername.trim(), adminFullName: adminFullName.trim() }),
    onSuccess: (res) => {
      toast.ok(t('orgs.created', { name: res.org.name }))
      onCreated(res)
    },
    onError: (err) => setError(errorMessage(err, t)),
  })
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={t('orgs.add')}
      description={t('orgs.addHelp')}
      icon={Icon.unit}
      footer={
        <>
          <button type="button" className="pf-btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button type="submit" form="org-form" className="pf-btn pf-btn--primary" disabled={save.isPending}>
            {save.isPending && <Spinner />} {t('orgs.create')}
          </button>
        </>
      }
    >
      <form
        id="org-form"
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          const problem =
            fieldError(t('orgs.name'), checkLabel(name, t, 100)) ??
            fieldError(t('orgs.firstUnit'), checkLabel(firstUnit, t, 50, false)) ??
            fieldError(t('settings.username'), checkUsername(adminUsername, t)) ??
            fieldError(t('settings.fullName'), checkPerson(adminFullName, t))
          setError(problem)
          if (!problem) save.mutate()
        }}
      >
        <Field label={t('orgs.name')} htmlFor="org-name">
          <input id="org-name" className="pf-input" value={name} onChange={(e) => setName((p) => accept(e.target.value, p, LABEL_CHARS))} required maxLength={100} autoFocus />
        </Field>
        <Field label={t('orgs.firstUnit')} hint={t('orgs.firstUnitHint')} htmlFor="org-unit">
          <input id="org-unit" className="pf-input" value={firstUnit} onChange={(e) => setFirstUnit((p) => accept(e.target.value, p, LABEL_CHARS))} maxLength={50} />
        </Field>
        <div className="pf-wizard-section__caps">{t('orgs.firstAdmin')}</div>
        <Field label={t('settings.username')} hint={t('settings.usernameHint')} htmlFor="org-admin-user">
          <input
            id="org-admin-user"
            className="pf-input pf-num"
            value={adminUsername}
            onChange={(e) => setAdminUsername((p) => accept(e.target.value.toLowerCase().trim(), p, USERNAME_CHARS))}
            required
            maxLength={USERNAME_MAX}
            autoComplete="off"
          />
        </Field>
        <Field label={t('settings.fullName')} htmlFor="org-admin-name">
          <input id="org-admin-name" className="pf-input" value={adminFullName} onChange={(e) => setAdminFullName((p) => accept(e.target.value, p, PERSON_CHARS))} required maxLength={PERSON_MAX} />
        </Field>
        {error && (
          <p className="pf-field__error" role="alert">
            {error}
          </p>
        )}
      </form>
    </Modal>
  )
}

function EditOrgDialog({ org, onClose, onSaved }: { org: Organization; onClose: () => void; onSaved: (o: Organization) => void }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [name, setName] = useState(org.name)
  const [active, setActive] = useState(org.active)
  const [error, setError] = useState<string | null>(null)
  const save = useMutation({
    mutationFn: () => api.put<Organization>(`/dev/orgs/${org.id}`, { name: name.trim(), active }),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ORGS_KEY })
      toast.ok(t('orgs.saved'))
      onSaved(res)
      onClose()
    },
    onError: (err) => setError(errorMessage(err, t)),
  })
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={t('orgs.edit')}
      icon={Icon.unit}
      footer={
        <>
          <button type="button" className="pf-btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button type="submit" form="org-edit-form" className="pf-btn pf-btn--primary" disabled={save.isPending}>
            {save.isPending && <Spinner />} {t('common.save')}
          </button>
        </>
      }
    >
      <form
        id="org-edit-form"
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          const problem = fieldError(t('orgs.name'), checkLabel(name, t, 100))
          setError(problem)
          if (!problem) save.mutate()
        }}
      >
        <Field label={t('orgs.name')} htmlFor="org-edit-name">
          <input id="org-edit-name" className="pf-input" value={name} onChange={(e) => setName((p) => accept(e.target.value, p, LABEL_CHARS))} required maxLength={100} autoFocus />
        </Field>
        <label className="pf-check">
          <Switch checked={active} onChange={setActive} label={t('common.active')} />
          {t('common.active')}
        </label>
        {!active && <p className="pf-field__hint">{t('orgs.offHint')}</p>}
        {error && (
          <p className="pf-field__error" role="alert">
            {error}
          </p>
        )}
      </form>
    </Modal>
  )
}
