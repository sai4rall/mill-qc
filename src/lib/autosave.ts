import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

export type SavePhase = 'idle' | 'dirty' | 'saving' | 'saved' | 'error' | 'blocked'

export interface SaveState {
  phase: SavePhase
  at?: Date
  error?: unknown
  /** Why the draft cannot be saved yet (e.g. a reading without a time). */
  message?: string
}

export type BuildResult<Req> = { request: Req } | { error: string } | null

interface Options<Req, Res> {
  /** Builds the request from the current form; null when there is nothing worth saving. */
  build: () => BuildResult<Req>
  save: (request: Req) => Promise<Res>
  onSaved: (response: Res) => void
  delayMs?: number
}

/**
 * Saves a draft shortly after the last change, one request at a time; changes made while a save is running
 * are saved right after it. `flush()` saves now and resolves to whether everything is saved.
 */
export function useAutosave<Req, Res>(options: Options<Req, Res>) {
  const [state, setState] = useState<SaveState>({ phase: 'idle' })
  const opts = useRef(options)
  useLayoutEffect(() => {
    opts.current = options
  })

  const version = useRef(0)
  const savedVersion = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const inflight = useRef<Promise<boolean> | null>(null)
  const runRef = useRef<() => Promise<boolean>>(async () => true)

  const schedule = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void runRef.current(), opts.current.delayMs ?? 1200)
  }, [])

  const run = useCallback(async (): Promise<boolean> => {
    if (inflight.current) await inflight.current.catch(() => false)
    if (version.current === savedVersion.current) return true
    const built = opts.current.build()
    const v = version.current
    if (built === null) {
      savedVersion.current = v
      setState({ phase: 'idle' })
      return true
    }
    if ('error' in built) {
      setState({ phase: 'blocked', message: built.error })
      return false
    }
    setState((s) => ({ ...s, phase: 'saving' }))
    const p = opts.current
      .save(built.request)
      .then((res) => {
        savedVersion.current = Math.max(savedVersion.current, v)
        opts.current.onSaved(res)
        const caughtUp = version.current === v
        setState({ phase: caughtUp ? 'saved' : 'dirty', at: new Date() })
        if (!caughtUp) schedule()
        return true
      })
      .catch((error: unknown) => {
        setState({ phase: 'error', error })
        return false
      })
      .finally(() => {
        inflight.current = null
      })
    inflight.current = p
    return p
  }, [schedule])

  useLayoutEffect(() => {
    runRef.current = run
  }, [run])

  useEffect(() => () => clearTimeout(timer.current), [])

  /** Call after every edit. */
  const touch = useCallback(() => {
    version.current++
    setState((s) => (s.phase === 'saving' ? s : { phase: 'dirty' }))
    schedule()
  }, [schedule])

  const flush = useCallback(() => {
    clearTimeout(timer.current)
    return run()
  }, [run])

  /** Forget pending edits (after loading a different report). */
  const reset = useCallback(() => {
    clearTimeout(timer.current)
    version.current = 0
    savedVersion.current = 0
    setState({ phase: 'idle' })
  }, [])

  const pending = state.phase === 'dirty' || state.phase === 'saving' || state.phase === 'error' || state.phase === 'blocked'
  return { state, touch, flush, reset, pending }
}
