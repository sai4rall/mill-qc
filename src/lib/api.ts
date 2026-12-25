// A small fetch wrapper: JWT on every call, JSON in and out, one error type, and a global
// "signed out" event when the server answers 401.

const TOKEN_KEY = 'pf.token'
const ORG_KEY = 'pf.org'
/** Header naming the organization a dev admin is working in (other users always work in their own). */
const ORG_HEADER = 'X-Org-Id'
export const UNAUTHORIZED_EVENT = 'pf:unauthorized'
/** Fired when the server says the account must choose a new password before anything else. */
export const PASSWORD_CHANGE_EVENT = 'pf:password-change'
/** Header on the app's own automatic refreshes: the server does not count them as the user being active. */
const BACKGROUND_HEADER = 'X-Background'

let token: string | null = readStored()

function readStored(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

let activeOrg: number | null = (() => {
  try {
    return Number(localStorage.getItem(ORG_KEY)) || null
  } catch {
    return null
  }
})()

/** The organization a dev admin has opened; sent with every call. */
export function getActiveOrg(): number | null {
  return activeOrg
}

export function setActiveOrg(next: number | null): void {
  activeOrg = next
  try {
    if (next) localStorage.setItem(ORG_KEY, String(next))
    else localStorage.removeItem(ORG_KEY)
  } catch {
    // private mode: keep it in memory only
  }
}

export function getToken(): string | null {
  return token
}

export function setToken(next: string | null): void {
  token = next
  try {
    if (next) localStorage.setItem(TOKEN_KEY, next)
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    // private mode: keep the token in memory only
  }
}

/**
 * Re-reads the token and the opened organization that another tab of this browser stored.
 * Returns true when the token changed (signed in, out, or as someone else there).
 */
export function syncFromStorage(): boolean {
  const stored = readStored()
  if (stored === token) return false
  token = stored
  try {
    activeOrg = Number(localStorage.getItem(ORG_KEY)) || null
  } catch {
    // private mode: keep this tab's choice
  }
  return true
}

/** An error answer from the API. `status` 0 means the server could not be reached. */
export class ApiError extends Error {
  status: number
  fields: Record<string, string> | undefined

  /** A machine-readable reason, e.g. PASSWORD_CHANGE_REQUIRED. */
  code: string | undefined
  /** The whole error answer (some carry more, e.g. the earlier samples of a truck). */
  data: Record<string, unknown> | undefined

  constructor(status: number, message: string, fields?: Record<string, string>, code?: string, data?: Record<string, unknown>) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.fields = fields
    this.code = code
    this.data = data
  }
}

type QueryValue = string | number | boolean | null | undefined
export type Query = Record<string, QueryValue>

function buildUrl(path: string, query?: Query): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === null || value === undefined || value === '') continue
    params.set(key, String(value))
  }
  const qs = params.toString()
  return `/api${path}${qs ? `?${qs}` : ''}`
}

async function send(method: string, path: string, body?: unknown, query?: Query, signal?: AbortSignal, org: number | null = activeOrg, background = false): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Bearer ${token}`
  if (org) headers[ORG_HEADER] = String(org)
  if (background) headers[BACKGROUND_HEADER] = '1'

  let res: Response
  try {
    res = await fetch(buildUrl(path, query), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    throw new ApiError(0, 'network')
  }

  if (!res.ok) {
    let data: { error?: string; fields?: Record<string, string>; code?: string; [k: string]: unknown } | null = null
    try {
      data = await res.json()
    } catch {
      data = null
    }
    if (res.status === 401 && path !== '/auth/login' && path !== '/auth/logout') {
      setToken(null)
      window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT, { detail: data?.error }))
    }
    if (res.status === 403 && data?.code === 'PASSWORD_CHANGE_REQUIRED') window.dispatchEvent(new Event(PASSWORD_CHANGE_EVENT))
    throw new ApiError(res.status, data?.error ?? `HTTP ${res.status}`, data?.fields, data?.code, data ?? undefined)
  }
  return res
}

/** Ends the session on the server (the token stops working everywhere). Never throws. */
export async function logoutOnServer(): Promise<void> {
  if (!token) return
  try {
    await fetch('/api/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, keepalive: true })
  } catch {
    // offline: the session still ends on the server after the inactivity time-out
  }
}

async function json<T>(method: string, path: string, body?: unknown, query?: Query, signal?: AbortSignal, org?: number | null, background = false): Promise<T> {
  const res = await send(method, path, body, query, signal, org === undefined ? activeOrg : org, background)
  if (res.status === 204) return null as T
  const text = await res.text()
  return (text ? JSON.parse(text) : null) as T
}

export const api = {
  get: <T>(path: string, query?: Query, signal?: AbortSignal) => json<T>('GET', path, undefined, query, signal),
  put: <T>(path: string, body?: unknown) => json<T>('PUT', path, body ?? {}),
  post: <T>(path: string, body?: unknown) => json<T>('POST', path, body ?? {}),
  del: <T = null>(path: string) => json<T>('DELETE', path),
  /** An automatic refresh: does not keep an idle session alive. */
  background: <T>(path: string, query?: Query, signal?: AbortSignal) => json<T>('GET', path, undefined, query, signal, undefined, true),
}

/** The same calls, made inside a given organization (a dev admin managing an organization it has not opened). */
export function apiIn(org: number) {
  return {
    get: <T>(path: string, query?: Query, signal?: AbortSignal) => json<T>('GET', path, undefined, query, signal, org),
    put: <T>(path: string, body?: unknown) => json<T>('PUT', path, body ?? {}, undefined, undefined, org),
    post: <T>(path: string, body?: unknown) => json<T>('POST', path, body ?? {}, undefined, undefined, org),
    del: <T = null>(path: string) => json<T>('DELETE', path, undefined, undefined, undefined, org),
  }
}

/** Downloads a file the API produces (Excel), keeping the server's file name. */
export async function downloadFromApi(path: string, fallbackName: string): Promise<void> {
  const res = await send('GET', path)
  const blob = await res.blob()
  saveBlob(blob, fileNameOf(res.headers.get('Content-Disposition')) ?? fallbackName)
}

/**
 * The file name in a Content-Disposition header: the UTF-8 form (filename*=UTF-8''…) first, else a plain filename="…".
 * An RFC 2047 encoded name (=?UTF-8?Q?…?=) is not used as it is, since it would end up as the saved file's name.
 */
export function fileNameOf(disposition: string | null): string | null {
  if (!disposition) return null
  const star = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(disposition)
  if (star) {
    try {
      return decodeURIComponent(star[1].trim().replace(/^"|"$/g, ''))
    } catch {
      /* fall through to the plain name */
    }
  }
  const plain = /filename\s*=\s*"?([^";]+)"?/i.exec(disposition)
  const name = plain?.[1].trim()
  return name && !name.startsWith('=?') ? name : null
}

export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
