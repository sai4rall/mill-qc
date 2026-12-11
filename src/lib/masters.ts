import { useQuery } from '@tanstack/react-query'
import type { TFunction } from 'i18next'
import i18n from '../i18n'
import { api } from './api'
import type { Line, LookupKind, Masters, Param, ReportType, RiceReading, Source, SourceChoice, Unit } from './types'

export const mastersKey = ['masters'] as const

/** Units, lines, pick lists, limits and the reading columns — one call, cached for the session. */
export function useMasters() {
  return useQuery({ queryKey: mastersKey, queryFn: () => api.get<Masters>('/masters'), staleTime: 5 * 60_000 })
}

export function activeUnits(m: Masters | undefined): Unit[] {
  return (m?.units ?? []).filter((u) => u.active)
}

export function linesOf(m: Masters | undefined, unitId: number | null, type: ReportType, includeInactive = false): Line[] {
  return (m?.lines ?? [])
    .filter((l) => l.lineType === type && (unitId === null || l.unitId === unitId) && (includeInactive || l.active))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code))
}

export function lookupNames(m: Masters | undefined, kind: LookupKind): string[] {
  return (m?.lookups ?? [])
    .filter((l) => l.kind === kind && l.active)
    .map((l) => l.name)
    .sort((a, b) => a.localeCompare(b))
}

// ------------------------------------------------------------------ column presentation

/** Merged headings drawn above the rice columns, as on the paper sheet. */
export const RICE_GROUPS: Record<string, 'vta' | 'silky1' | 'silky2' | 'final' | 'rejection'> = {
  vta1Broken: 'vta',
  vta2Broken: 'vta',
  vta3Broken: 'vta',
  silky1Broken: 'silky1',
  silky1Dd: 'silky1',
  silky2Broken: 'silky2',
  silky2Dd: 'silky2',
  finalBroken: 'final',
  finalDd: 'final',
  rejectionWhite: 'rejection',
  rejectionPaddy: 'rejection',
}

function translated(t: TFunction, key: string, fallback: string): string {
  return i18n.exists(key) ? String(t(key as never)) : fallback
}

/** Full name of a rice reading, e.g. "Silky 1st pass DD". */
export function riceLabel(t: TFunction, p: Pick<Param, 'key' | 'label' | 'group'>): string {
  return translated(t, `params.rice.${p.key}`, p.group ? `${p.group} ${p.label}` : p.label)
}

export function riceShortLabel(t: TFunction, p: Pick<Param, 'key' | 'label'>): string {
  return translated(t, `params.riceShort.${p.key}`, p.label)
}

export function riceGroupLabel(t: TFunction, group: string): string {
  return translated(t, `params.groups.${group}`, group)
}

/** Name of a dryer reading; the cracks column is called by the line's own defect label (Cracks / Chakey). */
export function dryerLabel(t: TFunction, key: string, fallback: string, defectLabel?: string | null): string {
  if (key === 'cracks' && defectLabel) {
    const lower = defectLabel.trim().toLowerCase()
    if (lower === 'chakey') return translated(t, 'params.dryer.chakey', defectLabel)
    if (lower === 'cracks') return translated(t, 'params.dryer.cracks', defectLabel)
    return defectLabel
  }
  return translated(t, `params.dryer.${key}`, fallback)
}

/** The paraboil sheet's column order: text columns sit between the readings. */
export const DRYER_LAYOUT: ReadonlyArray<{ key: string; kind: 'time' | 'text' | 'number'; list?: LookupKind; size?: 'xs' | 'text' | 'wide' }> = [
  { key: 'time', kind: 'time', size: 'xs' },
  { key: 'variety', kind: 'text', list: 'VARIETY' },
  { key: 'mc', kind: 'number' },
  { key: 'batchNo', kind: 'text', size: 'xs' },
  { key: 'dryersNo', kind: 'text', size: 'xs' },
  { key: 'broken', kind: 'number' },
  { key: 'dd', kind: 'number' },
  { key: 'halfBoiled', kind: 'number' },
  { key: 'overBoiled', kind: 'number' },
  { key: 'cracks', kind: 'number' },
  { key: 'batchHours', kind: 'number' },
  { key: 'siloNo', kind: 'text', size: 'xs' },
  { key: 'operator', kind: 'text', list: 'OPERATOR' },
  { key: 'qcSupervisor', kind: 'text', list: 'SUPERVISOR' },
  { key: 'remarks', kind: 'text', size: 'wide' },
  { key: 'adm', kind: 'number' },
  { key: 'shade', kind: 'number' },
]

export const DRYER_TEXT_KEYS = ['time', 'variety', 'batchNo', 'dryersNo', 'siloNo', 'operator', 'qcSupervisor', 'remarks'] as const
export type DryerTextKey = (typeof DRYER_TEXT_KEYS)[number]

/** The sources of a rice parameter, in list order (switched-off ones only with `all`). */
export function sourcesOf(m: Masters | undefined, parameter: string, all = false): Source[] {
  return (m?.sources ?? [])
    .filter((s) => s.parameter === parameter && (all || s.active))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
}

/**
 * Tidies a choice of sources: drops a parameter whose choice covers every source that is switched on (that is
 * "mixed") or that has nothing picked. The server applies the same rule.
 */
export function tidySources(m: Masters | undefined, choice: SourceChoice | undefined): SourceChoice {
  const out: SourceChoice = {}
  for (const [key, names] of Object.entries(choice ?? {})) {
    if (!names.length) continue
    const active = sourcesOf(m, key).map((s) => s.name)
    const mixed = active.length > 0 && active.every((n) => names.includes(n)) && names.length === active.length
    if (!mixed) out[key] = names
  }
  return out
}

/**
 * The rice parameters whose sample source a report shows: recorded with a source, and the organization has sources
 * listed for it (switched-off ones count, past readings may name them).
 */
export function shownSourceParams(m: Masters | undefined, params: Param[]): Param[] {
  return params.filter((p) => p.sourced && sourcesOf(m, p.key, true).length > 0)
}

/** A reading's sample source on a report: null when nothing was read, 'mixed', or the sources it came from. */
export function readingSource(r: RiceReading, key: string): null | 'mixed' | string[] {
  const v = r.values[key]
  if (v === null || v === undefined) return null
  const names = r.sources?.[key]
  return names?.length ? names : 'mixed'
}

/** Whether a reading gets a source row on a report: at least one shown parameter was read. */
export function hasSourceRow(r: RiceReading, shown: Param[]): boolean {
  return shown.some((p) => readingSource(r, p.key) !== null)
}
