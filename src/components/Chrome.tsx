// The app frame: the side navigation (a drawer on small screens), the language switch and the account menu.
import * as Menu from '@radix-ui/react-dropdown-menu'
import { Suspense, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/auth'
import { LANGUAGES } from '../i18n'
import type { Lang } from '../lib/types'
import { versionLabel } from '../version'
import { Icon } from './icons'
import { PasswordForm } from './PasswordForm'
import { Modal, Segmented, Skeleton } from './ui'

export function LanguageSwitch({ size = 'md' }: { size?: 'sm' | 'md' }) {
  const { t, i18n } = useTranslation()
  const { savePreferences } = useAuth()
  return (
    <Segmented<Lang>
      label={t('lang.label')}
      size={size}
      value={(LANGUAGES.find((l) => l.id === i18n.language)?.id ?? 'en') as Lang}
      onChange={(next) => {
        void i18n.changeLanguage(next)
        savePreferences({ language: next })
      }}
      options={LANGUAGES.map((l) => ({ value: l.id, label: <span lang={l.id}>{l.short}</span>, title: l.label }))}
    />
  )
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .map((w) => w.replace(/[^\p{L}\p{N}]/gu, ''))
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('')
}

function UserMenu({ onChangePassword }: { onChangePassword: () => void }) {
  const { t } = useTranslation()
  const { user, logout } = useAuth()
  if (!user) return null
  return (
    <Menu.Root>
      <Menu.Trigger className="pf-nav__user" aria-label={`${t('user.menu')}: ${user.fullName}`}>
        <span className="pf-avatar">{initials(user.fullName)}</span>
        <span className="pf-nav__user-text min-w-0">
          <span className="pf-nav__user-name block truncate">{user.fullName}</span>
          <span className="pf-nav__user-role block">{t(`roles.${user.role}`)}</span>
        </span>
        <Icon.chevronDown aria-hidden width={16} height={16} className="pf-nav__user-text ml-auto opacity-70" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content className="pf-menu" align="end" side="top" sideOffset={8} collisionPadding={12}>
          <Menu.Label className="pf-menu__label">{t('user.signedInAs')}</Menu.Label>
          <div className="px-3 pb-2">
            <div className="text-sm font-semibold">{user.fullName}</div>
            <div className="pf-muted pf-num text-xs">
              {user.username} · {t(`roles.${user.role}`)}
            </div>
          </div>
          <Menu.Separator className="pf-menu__sep" />
          <Menu.Item className="pf-menu__item" onSelect={onChangePassword}>
            <Icon.password aria-hidden /> {t('user.changePassword')}
          </Menu.Item>
          <Menu.Item className="pf-menu__item pf-menu__item--danger" onSelect={logout}>
            <Icon.logout aria-hidden /> {t('user.signOut')}
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  )
}

function ChangePasswordDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t } = useTranslation()
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={t('password.title')}
      description={t('password.rules')}
      icon={Icon.password}
      footer={
        <>
          <button type="button" className="pf-btn" onClick={() => onOpenChange(false)}>
            {t('common.cancel')}
          </button>
          <button type="submit" form="pw-form" className="pf-btn pf-btn--primary">
            {t('common.save')}
          </button>
        </>
      }
    >
      {open && <PasswordForm formId="pw-form" onDone={() => onOpenChange(false)} />}
    </Modal>
  )
}

export function AppShell() {
  const { t } = useTranslation()
  const { isAdmin, isDev, isSupport, org, openOrg, can } = useAuth()
  const platform = isDev || isSupport
  const location = useLocation()
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState(false)

  useEffect(() => setOpen(false), [location.pathname, location.search])
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const link = (to: string, label: string, NavIcon: typeof Icon.dashboard, end = false) => (
    <li>
      <NavLink to={to} end={end} className="pf-nav__link">
        <NavIcon aria-hidden />
        <span>{label}</span>
      </NavLink>
    </li>
  )

  return (
    <div className="pf-shell" data-nav="side" data-nav-open={open}>
      <a href="#main" className="pf-skip">
        {t('nav.skipToContent')}
      </a>
      <aside className="pf-shell__nav" id="app-nav">
        <nav className="pf-nav" aria-label={t('app.productLong')}>
          <Link to="/" className="pf-nav__brand">
            <img className="pf-nav__logo" src="/logo.png" alt="" width={44} height={44} />
            <div className="min-w-0">
              <div className="pf-nav__name">{org?.name || (isDev ? t('orgs.devConsole') : isSupport ? t('roles.SUPPORT') : t('app.company'))}</div>
              <div className="pf-nav__sub">{t('app.productLong')}</div>
            </div>
          </Link>
          {platform && (
            <>
              <div className="pf-nav__section">{isDev ? t('orgs.eyebrow') : t('roles.SUPPORT')}</div>
              <ul className="pf-nav__list">
                {link('/orgs', t('orgs.title'), Icon.unit)}
                {isDev && link('/activity', t('activity.title'), Icon.activity)}
                {isDev && link('/people', t('people.title'), Icon.users)}
                {isDev && link('/access', t('access.title'), Icon.shield)}
              </ul>
              {org && (
                <div className="pf-nav__org">
                  <span className="min-w-0 truncate">{t('orgs.workingInShort', { name: org.name })}</span>
                  <button type="button" className="pf-nav__org-leave" onClick={() => openOrg(null)}>
                    {t('orgs.leave')}
                  </button>
                </div>
              )}
            </>
          )}
          {(!platform || org) && (
          <>
          {can('DASHBOARD') && (
            <>
              <div className="pf-nav__section">{t('nav.overview')}</div>
              <ul className="pf-nav__list">{link('/', t('nav.dashboard'), Icon.dashboard, true)}</ul>
            </>
          )}
          {(can('RICE_ENTRY') || can('RICE_REPORTS')) && (
            <>
              <div className="pf-nav__section">{t('nav.rice')}</div>
              <ul className="pf-nav__list">
                {can('RICE_ENTRY') && link('/rice', t('nav.enterReadings'), Icon.enter)}
                {can('RICE_REPORTS') && link('/reports/rice', t('nav.riceReports'), Icon.sheet, true)}
              </ul>
            </>
          )}
          {(can('PARABOIL_ENTRY') || can('PARABOIL_REPORTS')) && (
            <>
              <div className="pf-nav__section">{t('nav.paraboil')}</div>
              <ul className="pf-nav__list">
                {can('PARABOIL_ENTRY') && link('/paraboil', t('nav.addBatches'), Icon.addBatch)}
                {can('PARABOIL_REPORTS') && link('/reports/paraboil', t('nav.paraboilReports'), Icon.sheet, true)}
              </ul>
            </>
          )}
          {(can('SAMPLE_COLLECTION') || can('SAMPLES') || can('SAMPLE_REPORT')) && (
            <>
              <div className="pf-nav__section">{t('nav.samples')}</div>
              <ul className="pf-nav__list">
                {can('SAMPLE_COLLECTION') && link('/samples/collect', t('nav.collectSample'), Icon.truck)}
                {can('SAMPLES') && link('/samples', t('nav.sampleList'), Icon.atLab, true)}
                {can('SAMPLE_REPORT') && link('/samples/report', t('nav.sampleReport'), Icon.clock)}
              </ul>
            </>
          )}
          {platform && org && can('CATALOG') && (
            <>
              <div className="pf-nav__section">{t('nav.catalog')}</div>
              <ul className="pf-nav__list">{link('/catalog', t('catalog.title'), Icon.lists)}</ul>
            </>
          )}
          {isSupport && org && can('USERS') && (
            <>
              <div className="pf-nav__section">{t('nav.admin')}</div>
              <ul className="pf-nav__list">{link('/support-users', t('support.usersTitle'), Icon.users)}</ul>
            </>
          )}
          {isAdmin && (can('SETTINGS') || can('USERS')) && (
            <>
              <div className="pf-nav__section">{t('nav.admin')}</div>
              <ul className="pf-nav__list">{link(can('SETTINGS') ? '/settings' : '/settings?tab=users', t('nav.settings'), Icon.settings)}</ul>
            </>
          )}
          </>
          )}
          <div className="pf-nav__spacer" />
          <div className="pf-nav__footer">
            <div className="pf-nav__prefs">
              <LanguageSwitch />
            </div>
            <UserMenu onChangePassword={() => setPassword(true)} />
            <div className="pf-nav__version">{versionLabel()}</div>
          </div>
        </nav>
      </aside>
      <div className="pf-shell__scrim" onClick={() => setOpen(false)} aria-hidden />
      <div className="pf-shell__main">
        <header className="pf-topbar">
          <button type="button" className="pf-btn pf-btn--ghost pf-btn--icon" onClick={() => setOpen(true)} aria-label={t('nav.openMenu')} aria-expanded={open} aria-controls="app-nav">
            <Icon.menu aria-hidden />
          </button>
          <Link to="/" className="pf-topbar__brand">
            <img src="/logo.png" alt="" width={32} height={32} />
            <span className="truncate">{t('app.product')}</span>
          </Link>
        </header>
        <main id="main" className="pf-main" tabIndex={-1}>
          <Suspense fallback={<Skeleton style={{ height: '60vh', borderRadius: 'var(--pf-radius-card)' }} />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
      <ChangePasswordDialog open={password} onOpenChange={setPassword} />
    </div>
  )
}
