import { useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useLocation } from 'react-router-dom'
import { toast } from '../components/toast'
import { isLang } from '../i18n'
import { api, getActiveOrg, getToken, logoutOnServer, PASSWORD_CHANGE_EVENT, setActiveOrg, setToken, syncFromStorage, UNAUTHORIZED_EVENT } from '../lib/api'
import type { Lang, LoginResponse, Screen, UserInfo } from '../lib/types'
import { ForcedPasswordChange } from '../components/PasswordForm'

interface AuthContextValue {
  user: UserInfo | null
  /** False until a saved session has been checked with the server. */
  ready: boolean
  canEdit: boolean
  isAdmin: boolean
  /** A dev admin: manages every organization. */
  isDev: boolean
  /** A support user: works in any organization on reports and passwords. */
  isSupport: boolean
  /** May reopen and delete submitted reports. */
  canManageReports: boolean
  /** Whether a screen is switched on for this user (dev admins: always). */
  can: (screen: Screen) => boolean
  /** The organization being worked in: the user's own, or the one a dev admin has opened (null until one is opened). */
  org: { id: number; name: string } | null
  /** Dev admin: work inside this organization (or leave it with null). */
  openOrg: (org: { id: number; name: string } | null) => void
  login: (username: string, password: string) => Promise<UserInfo>
  logout: () => void
  /** Remembers the language on the account (best effort; also kept in this browser). */
  savePreferences: (prefs: { language?: Lang }) => void
  /** Called after the password changes: the server issues a new token. */
  replaceSession: (res: LoginResponse) => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const { i18n, t } = useTranslation()
  const [user, setUser] = useState<UserInfo | null>(null)
  const [ready, setReady] = useState(() => !getToken())
  const [opened, setOpened] = useState<{ id: number; name: string } | null>(readOpened)
  // A language chosen on the sign-in screen wins over the one stored on the account.
  const choseBeforeLogin = useRef<{ language?: Lang }>({})

  useEffect(() => {
    if (!getToken()) return
    let cancelled = false
    api
      .get<UserInfo>('/auth/me')
      .then((me) => {
        if (!cancelled) setUser(me)
      })
      .catch(() => {
        if (!cancelled) setToken(null)
      })
      .finally(() => {
        if (!cancelled) setReady(true)
      })
    return () => {
      cancelled = true
    }
  }, [])

  // Screen switches made by a dev admin apply without signing in again: re-read the account now and then.
  // The same call tells the server the user is still at work (only when they used the app in the last minute),
  // so a session in use never times out while a screen left alone does.
  useEffect(() => {
    if (!user) return
    const refresh = () => {
      if (document.visibilityState !== 'visible' || !getToken()) return
      const active = Date.now() - lastActivity() < 60_000
      ;(active ? api.get<UserInfo>('/auth/me') : api.background<UserInfo>('/auth/me'))
        .then((me) =>
          setUser((cur) => (cur && cur.id === me.id ? { ...cur, screens: me.screens, role: me.role, orgName: me.orgName, mustChangePassword: me.mustChangePassword, idleMinutes: me.idleMinutes } : cur)),
        )
        .catch(() => undefined)
    }
    const timer = window.setInterval(refresh, 60_000)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [user?.id])

  useEffect(() => {
    const onUnauthorized = (e: Event) => {
      const reason = (e as CustomEvent<string | undefined>).detail
      setUser((current) => {
        if (current) toast.info(reason || t('errors.sessionExpired'))
        return null
      })
      queryClient.clear()
    }
    // The server says a new password must be chosen first: re-read the account so the password page shows.
    const onPasswordChange = () => {
      setUser((current) => (current ? { ...current, mustChangePassword: true } : current))
    }
    // One sign-in for every tab of this browser (the server allows one session per account):
    // signed out in another tab → signed out here; signed in (or as someone else) there → the same here.
    let seq = 0
    const follow = () => {
      if (!syncFromStorage()) return
      const mine = ++seq
      queryClient.clear()
      if (!getToken()) {
        setUser(null)
        setOpened(null)
        return
      }
      api
        .get<UserInfo>('/auth/me')
        .then((me) => {
          if (mine !== seq) return
          setOpened(readOpened())
          setUser(me)
          setReady(true)
        })
        .catch(() => {
          if (mine === seq) setUser(null)
        })
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key === TOKEN_STORAGE_KEY || e.key === null) follow()
    }
    // A tab the browser put to sleep misses storage events: check again when it is shown.
    const onVisible = () => {
      if (document.visibilityState === 'visible') follow()
    }
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
    window.addEventListener(PASSWORD_CHANGE_EVENT, onPasswordChange)
    window.addEventListener('storage', onStorage)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
      window.removeEventListener(PASSWORD_CHANGE_EVENT, onPasswordChange)
      window.removeEventListener('storage', onStorage)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [queryClient, t])

  const savePreferences = useCallback(
    (prefs: { language?: Lang }) => {
      if (!user) {
        choseBeforeLogin.current = { ...choseBeforeLogin.current, ...prefs }
        return
      }
      setUser({ ...user, ...prefs })
      api.put<UserInfo>('/auth/preferences', prefs).catch(() => undefined)
    },
    [user],
  )

  const login = useCallback(
    async (username: string, password: string) => {
      const res = await api.post<LoginResponse>('/auth/login', { username, password })
      setToken(res.token)
      queryClient.clear()
      const chosen = choseBeforeLogin.current
      const accountLang = isLang(res.user.language) ? res.user.language : null
      let next = res.user
      if (chosen.language) {
        next = { ...res.user, ...chosen }
        api.put<UserInfo>('/auth/preferences', chosen).catch(() => undefined)
      }
      if (!chosen.language && accountLang && accountLang !== i18n.language) void i18n.changeLanguage(accountLang)
      choseBeforeLogin.current = {}
      setUser(next)
      setReady(true)
      return next
    },
    [i18n, queryClient],
  )

  const openOrg = useCallback(
    (next: { id: number; name: string } | null) => {
      setActiveOrg(next?.id ?? null)
      try {
        if (next) localStorage.setItem('pf.orgName', next.name)
        else localStorage.removeItem('pf.orgName')
      } catch {
        // private mode
      }
      setOpened(next)
      queryClient.clear()
    },
    [queryClient],
  )

  const logout = useCallback(() => {
    void logoutOnServer().finally(() => setToken(null))
    setUser(null)
    setActiveOrg(null)
    setOpened(null)
    queryClient.clear()
  }, [queryClient])

  // Sign out after the configured minutes without activity (mouse, keys, touch) in any tab of this browser.
  const idleMinutes = user?.idleMinutes ?? 0
  useEffect(() => {
    if (!user || idleMinutes <= 0) return
    markActivity(true)
    let warned = false
    const onActivity = () => {
      markActivity()
      warned = false
    }
    const events: Array<keyof WindowEventMap> = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll']
    events.forEach((ev) => window.addEventListener(ev, onActivity, { passive: true }))
    const check = window.setInterval(() => {
      const idleMs = Date.now() - lastActivity()
      const limit = idleMinutes * 60_000
      if (idleMs >= limit) {
        toast.info(t('session.idleSignedOut', { minutes: idleMinutes }))
        logout()
      } else if (!warned && limit - idleMs <= Math.min(60_000, limit / 4)) {
        warned = true
        toast.info(t('session.idleWarning'))
      }
    }, 5_000)
    return () => {
      events.forEach((ev) => window.removeEventListener(ev, onActivity))
      window.clearInterval(check)
    }
  }, [user?.id, idleMinutes, logout, t])

  const replaceSession = useCallback((res: LoginResponse) => {
    setToken(res.token)
    setUser(res.user)
    queryClient.invalidateQueries()
  }, [queryClient])

  const isDev = user?.role === 'DEV_ADMIN'
  const isSupport = user?.role === 'SUPPORT'
  // Dev admins and support users belong to no organization: they open one.
  const org = isDev || isSupport ? opened : user?.orgId ? { id: user.orgId, name: user.orgName ?? '' } : null
  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      ready,
      canEdit: user?.role === 'ADMIN' || user?.role === 'QC_SUPERVISOR' || ((isDev || isSupport) && !!org),
      isAdmin: user?.role === 'ADMIN' || (isDev && !!org),
      isDev,
      isSupport,
      canManageReports: user?.role === 'ADMIN' || ((isDev || isSupport) && !!org),
      can: (screen: Screen) => isDev || !!user?.screens?.includes(screen),
      org,
      openOrg,
      login,
      logout,
      savePreferences,
      replaceSession,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user, ready, login, logout, savePreferences, replaceSession, isDev, isSupport, org?.id, org?.name, openOrg],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}

/** The organization a dev admin or support user has open, as stored for every tab. */
function readOpened(): { id: number; name: string } | null {
  const id = getActiveOrg()
  let name = ''
  try {
    name = localStorage.getItem('pf.orgName') ?? ''
  } catch {
    name = ''
  }
  return id ? { id, name } : null
}

const TOKEN_STORAGE_KEY = 'pf.token'
const ACTIVITY_KEY = 'pf.lastActivity'
let lastActivityLocal = Date.now()
let lastWritten = 0

/** Remembers that the user did something (shared by every tab, so one busy tab keeps the others signed in). */
function markActivity(force = false) {
  const now = Date.now()
  lastActivityLocal = now
  if (!force && now - lastWritten < 5_000) return
  lastWritten = now
  try {
    localStorage.setItem(ACTIVITY_KEY, String(now))
  } catch {
    // private mode: this tab only
  }
}

/** When the user last did something in any tab of this browser. */
function lastActivity(): number {
  let shared = 0
  try {
    shared = Number(localStorage.getItem(ACTIVITY_KEY)) || 0
  } catch {
    shared = 0
  }
  return Math.max(lastActivityLocal, shared)
}

/** Sends visitors who are not signed in to the sign-in page (and back here afterwards). */
/** The first screen this user may open, for when the one asked for is switched off. */
export function homeFor(can: (s: Screen) => boolean): string | null {
  const order: Array<[Screen, string]> = [
    ['DASHBOARD', '/'],
    ['RICE_ENTRY', '/rice'],
    ['PARABOIL_ENTRY', '/paraboil'],
    ['RICE_REPORTS', '/reports/rice'],
    ['PARABOIL_REPORTS', '/reports/paraboil'],
    ['SETTINGS', '/settings'],
    ['USERS', '/settings?tab=users'],
    ['SAMPLE_COLLECTION', '/samples/collect'],
    ['SAMPLES', '/samples'],
    ['SAMPLE_REPORT', '/samples/report'],
    ['CATALOG', '/catalog'],
  ]
  return order.find(([s]) => can(s))?.[1] ?? null
}

/** Shows the page only when at least one of `screens` is switched on for the user. */
export function RequireScreen({ screens, children }: { screens: Screen[]; children: ReactNode }) {
  const { can, user } = useAuth()
  const { t } = useTranslation()
  if (screens.some(can)) return <>{children}</>
  const home = homeFor(can)
  // A sample collector has only the sample screens: anything else simply leads back to them.
  if (home && home !== '/' && (screens.includes('DASHBOARD') || user?.role === 'SAMPLE_COLLECTOR')) return <Navigate to={home} replace />
  return (
    <div className="pf-card pf-card--pad pf-screen-off" role="alert">
      <h1 className="pf-card__title">{t('access.offTitle')}</h1>
      <p className="pf-muted">{t('access.offBody')}</p>
    </div>
  )
}

export function RequireAuth({
  children,
  admin = false,
  dev = false,
  platform = false,
  support = false,
  anyOrg = false,
}: {
  children: ReactNode
  admin?: boolean
  /** Dev admins only. */
  dev?: boolean
  /** Dev admins and support users. */
  platform?: boolean
  /** Support users only. */
  support?: boolean
  anyOrg?: boolean
}) {
  const { user, ready, isAdmin, isDev, isSupport, org } = useAuth()
  const location = useLocation()
  if (!ready) return <div className="pf-boot" aria-busy="true" />
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  if (user.mustChangePassword) return <ForcedPasswordChange />
  if (dev && !isDev) return <Navigate to="/" replace />
  if (platform && !isDev && !isSupport) return <Navigate to="/" replace />
  if (support && !isSupport) return <Navigate to="/" replace />
  // Dev admins and support users work on the Organizations page until they open one.
  if ((isDev || isSupport) && !org && !anyOrg) return <Navigate to="/orgs" replace />
  if (admin && !isAdmin) return <Navigate to="/" replace />
  return <>{children}</>
}
