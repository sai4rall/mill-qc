import { useSyncExternalStore } from 'react'
import { Icon } from './icons'

type Tone = 'ok' | 'danger' | 'info'

interface ToastItem {
  id: number
  tone: Tone
  title: string
  description?: string
}

let items: ToastItem[] = []
let nextId = 1
const listeners = new Set<() => void>()

function emit() {
  for (const l of listeners) l()
}

function push(tone: Tone, title: string, description?: string) {
  const id = nextId++
  items = [...items.slice(-3), { id, tone, title, description }]
  emit()
  setTimeout(() => dismiss(id), tone === 'danger' ? 7000 : 4200)
  return id
}

function dismiss(id: number) {
  const before = items.length
  items = items.filter((t) => t.id !== id)
  if (items.length !== before) emit()
}

/** Short, non-blocking messages: toast.ok('Saved'), toast.error('Could not save', details). */
export const toast = {
  ok: (title: string, description?: string) => push('ok', title, description),
  error: (title: string, description?: string) => push('danger', title, description),
  info: (title: string, description?: string) => push('info', title, description),
  dismiss,
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function Toaster({ closeLabel }: { closeLabel: string }) {
  const list = useSyncExternalStore(subscribe, () => items, () => items)
  return (
    <div className="pf-toaster" role="region" aria-live="polite" aria-label="Notifications">
      {list.map((t) => {
        const ToneIcon = t.tone === 'ok' ? Icon.ok : t.tone === 'danger' ? Icon.error : Icon.info
        return (
          <div key={t.id} className="pf-toast" data-tone={t.tone} role={t.tone === 'danger' ? 'alert' : 'status'}>
            <ToneIcon className="pf-toast__icon" aria-hidden />
            <div className="pf-toast__text">
              <div className="pf-toast__title">{t.title}</div>
              {t.description && <div className="pf-toast__desc">{t.description}</div>}
            </div>
            <button type="button" className="pf-toast__close" onClick={() => dismiss(t.id)} aria-label={closeLabel}>
              <Icon.close width={16} height={16} aria-hidden />
            </button>
          </div>
        )
      })}
    </div>
  )
}
