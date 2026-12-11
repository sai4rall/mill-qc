// Who manages whom, and where a QC supervisor, viewer or sample collector works (one unit; all of it or some lines).
import type { TFunction } from 'i18next'
import type { AdminUser, Line, Masters, Role } from './types'

/** Place in the hierarchy: dev admin, support, admin, then QC supervisor / viewer / sample collector. */
export function rank(role: Role | undefined): number {
  return role === 'DEV_ADMIN' ? 4 : role === 'SUPPORT' ? 3 : role === 'ADMIN' ? 2 : 1
}

/** Roles that are limited to a unit and its lines. */
export function isLimitedRole(role: Role): boolean {
  return role === 'QC_SUPERVISOR' || role === 'VIEWER' || role === 'SAMPLE_COLLECTOR'
}

/** The organization roles `me` may give: those below their own. */
export function assignableRoles(me: Role | undefined): Role[] {
  return (['ADMIN', 'QC_SUPERVISOR', 'VIEWER', 'SAMPLE_COLLECTOR'] as Role[]).filter((r) => rank(r) < rank(me))
}

/** "Unit 1 · RM-1, PB-1", "Unit 1 · whole unit", or "Whole organization". */
export function describeAssignment(u: Pick<AdminUser, 'unitId' | 'allLines' | 'lineIds' | 'role'>, m: Masters | undefined, t: TFunction): string {
  if (!isLimitedRole(u.role) || u.unitId === null) return t('assign.wholeOrg')
  const unit = m?.units.find((x) => x.id === u.unitId)?.name ?? '?'
  if (u.allLines) return `${unit} · ${t('assign.wholeUnit')}`
  const codes = sortLines((m?.lines ?? []).filter((l) => u.lineIds.includes(l.id))).map((l) => l.code)
  return `${unit} · ${codes.join(', ') || '?'}`
}

/** Rice mills first, then dryer lines, each in sheet order. */
export function sortLines(lines: Line[]): Line[] {
  return [...lines].sort((a, b) => (a.lineType === b.lineType ? 0 : a.lineType === 'RICE' ? -1 : 1) || a.sortOrder - b.sortOrder || a.code.localeCompare(b.code))
}

/** Problems with an assignment before it is sent (the server checks the same). */
export function checkAssignment(role: Role, unitId: number | null, allLines: boolean, lineIds: number[], t: TFunction): string | null {
  if (!isLimitedRole(role)) return null
  if (unitId === null) return t('assign.needUnit')
  if (!allLines && lineIds.length === 0) return t('assign.needLines')
  return null
}
