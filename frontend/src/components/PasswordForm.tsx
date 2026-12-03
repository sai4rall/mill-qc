import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../auth/auth'
import { api } from '../lib/api'
import type { LoginResponse } from '../lib/types'
import { validateNewPassword } from '../lib/validation'
import { Icon } from './icons'
import { toast } from './toast'
import { errorMessage, Field, Spinner } from './ui'

/** The change-password fields; checks the same rules as the server before sending. */
export function PasswordForm({ formId, onDone, autoFocus = true }: { formId: string; onDone?: () => void; autoFocus?: boolean }) {
  const { t } = useTranslation()
  const { replaceSession } = useAuth()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<{ next?: string; confirm?: string }>({})

  async function submit(e: FormEvent) {
    e.preventDefault()
    const nextError = validateNewPassword(next, current, t)
    const confirmError = next !== confirm ? t('password.mismatch') : undefined
    setFieldErrors({ next: nextError ?? undefined, confirm: confirmError })
    if (nextError || confirmError) return
    setBusy(true)
    setError(null)
    try {
      const res = await api.post<LoginResponse>('/auth/change-password', { currentPassword: current, newPassword: next })
      replaceSession(res)
      toast.ok(t('password.changed'))
      setCurrent('')
      setNext('')
      setConfirm('')
      onDone?.()
    } catch (err) {
      setError(errorMessage(err, t))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form id={formId} className="flex flex-col gap-4" onSubmit={submit} noValidate>
      <Field label={t('password.current')} htmlFor={`${formId}-current`}>
        <input id={`${formId}-current`} type="password" className="pf-input" autoComplete="current-password" required maxLength={72} value={current} onChange={(e) => setCurrent(e.target.value)} autoFocus={autoFocus} />
      </Field>
      <Field label={t('password.next')} htmlFor={`${formId}-next`} hint={t('password.rules')} error={fieldErrors.next}>
        <input id={`${formId}-next`} type="password" className="pf-input" autoComplete="new-password" required minLength={8} maxLength={72} value={next} aria-invalid={fieldErrors.next ? true : undefined} onChange={(e) => setNext(e.target.value)} />
      </Field>
      <Field label={t('password.confirm')} htmlFor={`${formId}-confirm`} error={fieldErrors.confirm}>
        <input id={`${formId}-confirm`} type="password" className="pf-input" autoComplete="new-password" required maxLength={72} value={confirm} aria-invalid={fieldErrors.confirm ? true : undefined} onChange={(e) => setConfirm(e.target.value)} />
      </Field>
      {error && (
        <p className="pf-field__error" role="alert">
          {error}
        </p>
      )}
      <PasswordBusy busy={busy} />
    </form>
  )
}

function PasswordBusy({ busy }: { busy: boolean }) {
  return busy ? <Spinner /> : null
}

/** Shown instead of the app until an account with a generated or default password has chosen its own. */
export function ForcedPasswordChange() {
  const { t } = useTranslation()
  const { user, logout } = useAuth()
  return (
    <main className="pf-forced-password">
      <div className="pf-card pf-card--pad pf-forced-password__card">
        <div className="flex items-center gap-3">
          <Icon.password aria-hidden />
          <h1 className="pf-card__title">{t('password.forcedTitle')}</h1>
        </div>
        <p className="pf-muted">{t('password.forcedBody', { name: user?.fullName ?? '' })}</p>
        <PasswordForm formId="forced-pw" />
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="pf-btn" onClick={logout}>
            {t('user.signOut')}
          </button>
          <button type="submit" form="forced-pw" className="pf-btn pf-btn--primary">
            {t('password.saveNew')}
          </button>
        </div>
      </div>
    </main>
  )
}
