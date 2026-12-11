// Saving a report line by line: each line remembers what the server has and the version it was loaded at, and a save
// sends only the lines that changed (and are not submitted). Two people working on different lines of one report
// then never overwrite or block each other.
import type { LineState } from './types'

export class LineTracker {
  private saved = new Map<number, string>()
  private versions = new Map<number, number | null>()
  private states = new Map<number, LineState>()
  private sent = new Map<number, string>()

  /** Starts over from a report as loaded: `built` is each line as the screen would send it now. */
  load(built: Array<{ lineId: number }>, server: Array<{ lineId: number; version?: number | null; state?: LineState }>): void {
    this.saved.clear()
    this.versions.clear()
    this.states.clear()
    this.sent.clear()
    for (const l of built) this.saved.set(l.lineId, key(l))
    for (const l of server) {
      this.versions.set(l.lineId, l.version ?? null)
      if (l.state) this.states.set(l.lineId, l.state)
    }
  }

  locked(lineId: number): boolean {
    return this.states.get(lineId)?.status === 'SUBMITTED'
  }

  state(lineId: number): LineState | undefined {
    return this.states.get(lineId)
  }

  /** The lines to send: changed since loaded or last saved, and not submitted; each with its version. */
  changed<T extends { lineId: number }>(built: T[]): Array<T & { version: number | null }> {
    this.sent.clear()
    const out: Array<T & { version: number | null }> = []
    for (const l of built) {
      const k = key(l)
      if (this.locked(l.lineId) || this.saved.get(l.lineId) === k) continue
      this.sent.set(l.lineId, k)
      out.push({ ...l, version: this.versions.get(l.lineId) ?? null })
    }
    return out
  }

  /** After a save: the lines sent are now what the server has, at the versions it answered with. */
  afterSave(server: Array<{ lineId: number; version?: number | null; state?: LineState }>): void {
    for (const [id, k] of this.sent) {
      this.saved.set(id, k)
      this.versions.set(id, server.find((l) => l.lineId === id)?.version ?? null)
    }
    this.sent.clear()
    // Submitted / reopened by someone else shows at once; versions of lines not sent stay as loaded.
    for (const l of server) if (l.state) this.states.set(l.lineId, l.state)
  }
}

const key = (l: object) => JSON.stringify({ ...l, version: undefined })
