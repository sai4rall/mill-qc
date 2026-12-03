import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/auth'
import { LanguageSwitch } from '../components/Chrome'
import { Icon } from '../components/icons'
import { errorMessage, Field, Spinner } from '../components/ui'

export default function LoginPage() {
  const { t } = useTranslation()
  const { user, login } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const from = (location.state as { from?: string } | null)?.from ?? '/'
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (user) return <Navigate to={from} replace />

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await login(username.trim(), password)
      navigate(from, { replace: true })
    } catch (err) {
      setError(errorMessage(err, t))
      setBusy(false)
    }
  }

  return (
    <div className="pf-auth">
      <section className="pf-auth__brand pf-login-brand">
        <div className="pf-login-brand__top pf-rise">
          <img className="pf-login-logo" src="/logo.png" alt={t('app.companyFull')} width={64} height={64} />
          <div>
            <div className="pf-login-company">{t('app.companyFull')}</div>
            <div className="pf-login-product">{t('app.productLong')}</div>
          </div>
        </div>

        <div className="pf-login-hero pf-rise-2">
          <h1 className="pf-login-headline">{t('login.headline')}</h1>
          <p className="pf-login-pitch">{t('login.pitch')}</p>
          <ul className="pf-login-features">
            <li>
              <Icon.ok aria-hidden /> {t('login.feature1')}
            </li>
            <li>
              <Icon.ok aria-hidden /> {t('login.feature2')}
            </li>
            <li>
              <Icon.ok aria-hidden /> {t('login.feature3')}
            </li>
          </ul>
        </div>

        <div className="pf-login-sample pf-rise-3" aria-hidden>
          <div className="pf-login-sample__head">
            {t('login.sampleTitle')}
          </div>
          <div className="pf-login-sample__row">
            <span>{t('login.sampleFinal')}</span>
            <span className="pf-login-sample__cell" data-flag>
              8.60
            </span>
            <span className="pf-login-sample__note">{t('login.sampleFlag')}</span>
          </div>
          <div className="pf-login-sample__row">
            <span>{t('login.sampleMc')}</span>
            <span className="pf-login-sample__cell">13.98</span>
            <span className="pf-login-sample__note">12.00 – 14.50</span>
          </div>
          <div className="pf-login-sample__row">
            <span>{t('login.sampleYield')}</span>
            <span className="pf-login-sample__cell">66.50</span>
            <span className="pf-login-sample__note">%</span>
          </div>
        </div>

        <p className="pf-login-copy">{t('login.copyright', { year: new Date().getFullYear() })}</p>
      </section>

      <section className="pf-auth__panel">
        <div className="pf-auth__corner">
          <LanguageSwitch size="sm" />
        </div>
        <form className="pf-auth__form pf-rise-2" onSubmit={submit} noValidate>
          <div>
            <h2 className="pf-login-title">{t('login.welcome')}</h2>
            <p className="pf-muted mt-2">{t('login.subtitle')}</p>
          </div>
          {error && (
            <div className="pf-alert pf-alert--danger" role="alert">
              <Icon.error aria-hidden />
              <div className="pf-alert__body">{error}</div>
            </div>
          )}
          <Field label={t('login.username')} htmlFor="login-user">
            <div className="pf-input-wrap">
              <Icon.user aria-hidden />
              <input
                id="login-user"
                className="pf-input pf-input--lg"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                required
                autoFocus
                maxLength={50}
                value={username}
                onChange={(e) => setUsername(e.target.value.trim())}
              />
            </div>
          </Field>
          <Field label={t('login.password')} htmlFor="login-pass">
            <div className="pf-input-wrap">
              <Icon.padlock aria-hidden />
              <input
                id="login-pass"
                type={show ? 'text' : 'password'}
                className="pf-input pf-input--lg"
                autoComplete="current-password"
                required
                maxLength={72}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <span className="pf-input-wrap__end">
                <button type="button" className="pf-btn pf-btn--ghost pf-btn--icon pf-btn--sm" onClick={() => setShow((s) => !s)} aria-label={show ? t('login.hidePassword') : t('login.showPassword')} aria-pressed={show}>
                  {show ? <Icon.hide aria-hidden /> : <Icon.show aria-hidden />}
                </button>
              </span>
            </div>
          </Field>
          <button type="submit" className="pf-btn pf-btn--primary pf-btn--lg pf-btn--block" disabled={busy || !username.trim() || !password}>
            {busy && <Spinner />}
            {busy ? t('login.signingIn') : t('login.submit')}
            {!busy && <Icon.forward aria-hidden />}
          </button>
        </form>
      </section>
    </div>
  )
}
