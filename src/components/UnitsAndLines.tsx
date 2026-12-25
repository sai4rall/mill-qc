// Units and their lines (rice mills, dryer lines) of the open organization. Kept by support and the dev admin
// (Varieties and sources screen); organization admins see them but cannot change them.
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { TFunction } from 'i18next'
import { useState, type ReactNode } from 'react'
import { Icon } from './icons'
import { toast } from './toast'
import { errorMessage, Field, Modal, Segmented, Spinner, Switch } from './ui'
import { api } from '../lib/api'
import { mastersKey } from '../lib/masters'
import { allowWholeNumber, checkCode, checkLabel, CODE_CHARS, fieldError, LABEL_CHARS, LINE_CODE_MAX } from '../lib/validation'
import type { Line, Lookup, LookupKind, Masters, ReportType, Unit } from '../lib/types'

function useMastersUpdate() {
  const queryClient = useQueryClient()
  return { refresh: () => queryClient.invalidateQueries({ queryKey: mastersKey }) }
}

// ------------------------------------------------------------------ lines

interface LineDraft {
  id: number | null
  unitId: number
  code: string
  lineType: ReportType
  processLabel: string
  defaultVariety: string
  defectLabel: string
  sortOrder: string
  active: boolean
}

export function LinesTab({ masters, t }: { masters: Masters; t: TFunction }) {
  const update = useMastersUpdate()
  const [draft, setDraft] = useState<LineDraft | null>(null)
  const lines = [...masters.lines].sort((a, b) => a.lineType.localeCompare(b.lineType) * -1 || a.sortOrder - b.sortOrder)
  const unitName = (id: number) => masters.units.find((u) => u.id === id)?.name ?? ''
  const toggle = useMutation({
    mutationFn: (l: Line) => api.put<Line>(`/catalog/lines/${l.id}`, { ...l, active: !l.active }),
    onSuccess: () => {
      void update.refresh()
      toast.ok(t('settings.lineSaved'))
    },
    onError: (err) => toast.error(errorMessage(err, t)),
  })
  const blank = (): LineDraft => ({ id: null, unitId: masters.units[0]?.id ?? 1, code: '', lineType: 'RICE', processLabel: '', defaultVariety: '', defectLabel: '', sortOrder: String(lines.length + 1), active: true })

  return (
    <section className="pf-card">
      <header className="pf-card__header">
        <h2 className="pf-card__title">{t('settings.lines')}</h2>
        <button type="button" className="pf-btn pf-btn--primary pf-btn--sm" onClick={() => setDraft(blank())}>
          <Icon.add aria-hidden /> {t('settings.addLine')}
        </button>
      </header>
      <div className="overflow-x-auto">
        <table className="pf-table">
          <thead>
            <tr>
              <th scope="col">{t('settings.code')}</th>
              <th scope="col">{t('settings.type')}</th>
              <th scope="col">{t('settings.process')}</th>
              <th scope="col">{t('settings.defaultVariety')}</th>
              <th scope="col">{t('settings.defectLabel')}</th>
              {masters.units.length > 1 && <th scope="col">{t('common.unit')}</th>}
              <th scope="col" className="pf-table__num">
                {t('settings.order')}
              </th>
              <th scope="col">{t('common.active')}</th>
              <th scope="col" className="pf-table__actions">
                <span className="pf-sr-only">{t('common.actions')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.id} className={l.active ? '' : 'opacity-60'}>
                <td>
                  <span className="pf-code">{l.code}</span>
                </td>
                <td>{t(`reportType.${l.lineType}`)}</td>
                <td>{l.processLabel}</td>
                <td>{l.defaultVariety}</td>
                <td>{l.lineType === 'DRYER' ? l.defectLabel : '—'}</td>
                {masters.units.length > 1 && <td>{unitName(l.unitId)}</td>}
                <td className="pf-table__num">{l.sortOrder}</td>
                <td>
                  <Switch checked={l.active} onChange={() => toggle.mutate(l)} label={`${l.code} ${t('common.active')}`} disabled={toggle.isPending} />
                </td>
                <td className="pf-table__actions">
                  <button
                    type="button"
                    className="pf-btn pf-btn--ghost pf-btn--sm"
                    onClick={() =>
                      setDraft({
                        id: l.id,
                        unitId: l.unitId,
                        code: l.code,
                        lineType: l.lineType,
                        processLabel: l.processLabel ?? '',
                        defaultVariety: l.defaultVariety ?? '',
                        defectLabel: l.defectLabel ?? '',
                        sortOrder: String(l.sortOrder),
                        active: l.active,
                      })
                    }
                  >
                    <Icon.edit aria-hidden /> {t('common.edit')}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {draft && <LineDialog draft={draft} units={masters.units} lookups={masters.lookups} onClose={() => setDraft(null)} t={t} />}
    </section>
  )
}

/** The switched-on names of a list, plus the line's own value when it is not among them (set up before the lists, or switched off). */
function choices(lookups: Lookup[], kind: LookupKind, current: string) {
  const names = lookups.filter((l) => l.kind === kind && l.active).map((l) => l.name)
  return current && !names.includes(current) ? [current, ...names] : names
}

function LineDialog({ draft: initial, units, lookups, onClose, t }: { draft: LineDraft; units: Unit[]; lookups: Lookup[]; onClose: () => void; t: TFunction }) {
  const update = useMastersUpdate()
  const [d, setD] = useState(initial)
  const processKind: LookupKind = d.lineType === 'RICE' ? 'RICE_PROCESS' : 'DRYER_PROCESS'
  const processes = choices(lookups, processKind, d.lineType === initial.lineType ? initial.processLabel : '')
  const varieties = choices(lookups, 'VARIETY', initial.defaultVariety)
  const outOfList = (value: string, kind: LookupKind) => !!value && !lookups.some((l) => l.kind === kind && l.active && l.name === value)
  const [error, setError] = useState<string | null>(null)
  const save = useMutation({
    mutationFn: () => {
      const body = {
        unitId: d.unitId,
        code: d.code.trim(),
        lineType: d.lineType,
        processLabel: d.processLabel.trim() || null,
        defaultVariety: d.defaultVariety.trim() || null,
        defectLabel: d.lineType === 'DRYER' ? d.defectLabel.trim() || null : null,
        sortOrder: Number(d.sortOrder) || 0,
        active: d.active,
      }
      return d.id ? api.put<Line>(`/catalog/lines/${d.id}`, body) : api.post<Line>('/catalog/lines', body)
    },
    onSuccess: () => {
      void update.refresh()
      toast.ok(t('settings.lineSaved'))
      onClose()
    },
    onError: (err) => setError(errorMessage(err, t)),
  })
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={d.id ? t('settings.editLine') : t('settings.addLine')}
      icon={Icon.lines}
      footer={
        <>
          <button type="button" className="pf-btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button type="submit" form="line-form" className="pf-btn pf-btn--primary" disabled={save.isPending}>
            {save.isPending && <Spinner />} {t('common.save')}
          </button>
        </>
      }
    >
      <form
        id="line-form"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          const problem =
            fieldError(t('settings.code'), checkCode(d.code, t)) ??
            fieldError(t('settings.defectLabel'), checkLabel(d.defectLabel, t, 20, false))
          setError(problem)
          if (!problem) save.mutate()
        }}
      >
        <Field label={t('settings.code')} htmlFor="ln-code">
          <input id="ln-code" className="pf-input" required maxLength={LINE_CODE_MAX} value={d.code} onChange={(e) => CODE_CHARS.test(e.target.value.toUpperCase()) && setD({ ...d, code: e.target.value.toUpperCase() })} autoFocus />
        </Field>
        <div className="pf-field">
          <span className="pf-field__label">{t('settings.type')}</span>
          <Segmented
            label={t('settings.type')}
            value={d.lineType}
            disabled={!!d.id}
            onChange={(v) => setD({ ...d, lineType: v, processLabel: '' })}
            options={[
              { value: 'RICE', label: t('reports.rice'), icon: Icon.rice },
              { value: 'DRYER', label: t('reports.paraboil'), icon: Icon.paraboil },
            ]}
          />
        </div>
        <Field label={t('settings.process')} htmlFor="ln-process" hint={processes.length === 0 ? t('settings.noProcesses') : undefined}>
          <select id="ln-process" className="pf-select" value={d.processLabel} onChange={(e) => setD({ ...d, processLabel: e.target.value })}>
            <option value="">{t('settings.chooseOne')}</option>
            {processes.map((name) => (
              <option key={name} value={name}>
                {outOfList(name, processKind) ? `${name} ${t('settings.notInList')}` : name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('settings.defaultVariety')} htmlFor="ln-variety" hint={varieties.length === 0 ? t('settings.noVarieties') : undefined}>
          <select id="ln-variety" className="pf-select" value={d.defaultVariety} onChange={(e) => setD({ ...d, defaultVariety: e.target.value })}>
            <option value="">{t('settings.chooseOne')}</option>
            {varieties.map((name) => (
              <option key={name} value={name}>
                {outOfList(name, 'VARIETY') ? `${name} ${t('settings.notInList')}` : name}
              </option>
            ))}
          </select>
        </Field>
        {d.lineType === 'DRYER' && (
          <Field label={t('settings.defectLabel')} hint={t('settings.defectHint')} htmlFor="ln-defect">
            <input id="ln-defect" className="pf-input" maxLength={20} value={d.defectLabel} onChange={(e) => LABEL_CHARS.test(e.target.value) && setD({ ...d, defectLabel: e.target.value })} />
          </Field>
        )}
        <Field label={t('settings.order')} htmlFor="ln-order">
          <input id="ln-order" className="pf-input pf-input--num" inputMode="numeric" value={d.sortOrder} maxLength={3} onChange={(e) => allowWholeNumber(e.target.value) && setD({ ...d, sortOrder: e.target.value })} />
        </Field>
        {units.length > 1 && (
          <Field label={t('common.unit')} htmlFor="ln-unit">
            <select id="ln-unit" className="pf-select" value={d.unitId} onChange={(e) => setD({ ...d, unitId: Number(e.target.value) })}>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <label className="pf-check sm:col-span-2">
          <Switch checked={d.active} onChange={(v) => setD({ ...d, active: v })} label={t('common.active')} />
          {t('common.active')}
        </label>
        {error && (
          <p className="pf-field__error sm:col-span-2" role="alert">
            {error}
          </p>
        )}
      </form>
    </Modal>
  )
}

// ------------------------------------------------------------------ units

export function UnitsTab({ masters, t }: { masters: Masters; t: TFunction }) {
  const update = useMastersUpdate()
  const [name, setName] = useState('')
  const save = useMutation({
    mutationFn: (u: { id?: number; name: string; active: boolean }) => (u.id ? api.put<Unit>(`/catalog/units/${u.id}`, { name: u.name, active: u.active }) : api.post<Unit>('/catalog/units', { name: u.name, active: true })),
    onSuccess: () => {
      void update.refresh()
      toast.ok(t('settings.unitSaved'))
      setName('')
    },
    onError: (err) => toast.error(errorMessage(err, t)),
  })
  return (
    <section className="pf-card max-w-2xl">
      <header className="pf-card__header">
        <h2 className="pf-card__title">{t('settings.units')}</h2>
      </header>
      <ul className="pf-namelist">
        {masters.units.map((u) => (
          <UnitRow key={u.id} unit={u} onSave={(n, a) => save.mutate({ id: u.id, name: n, active: a })} t={t} />
        ))}
      </ul>
      <form
        className="flex gap-2 border-t border-[var(--pf-line)] p-[var(--pf-card-pad)]"
        onSubmit={(e) => {
          e.preventDefault()
          if (!name.trim()) return
          const problem = checkLabel(name, t, 50)
          if (problem) return void toast.error(problem)
          save.mutate({ name: name.trim(), active: true })
        }}
      >
        <input className="pf-input pf-input--sm" placeholder={t('settings.addUnit')} aria-label={t('settings.addUnit')} value={name} onChange={(e) => LABEL_CHARS.test(e.target.value) && setName(e.target.value)} maxLength={50} />
        <button type="submit" className="pf-btn pf-btn--sm" disabled={!name.trim() || save.isPending}>
          <Icon.add aria-hidden /> {t('common.add')}
        </button>
      </form>
    </section>
  )
}

function UnitRow({ unit, onSave, t }: { unit: Unit; onSave: (name: string, active: boolean) => void; t: TFunction }): ReactNode {
  const [name, setName] = useState(unit.name)
  return (
    <li>
      <span className="pf-chip pf-chip--primary">
        <Icon.unit aria-hidden />
      </span>
      <input className="pf-input pf-input--sm flex-1" value={name} onChange={(e) => LABEL_CHARS.test(e.target.value) && setName(e.target.value)} aria-label={t('common.name')} maxLength={50} />
      {name.trim() && name !== unit.name && (
        <button type="button" className="pf-btn pf-btn--primary pf-btn--sm" onClick={() => {
            const problem = checkLabel(name, t, 50)
            if (problem) toast.error(problem)
            else onSave(name.trim(), unit.active)
          }}>
          <Icon.check aria-hidden /> {t('common.save')}
        </button>
      )}
      <Switch checked={unit.active} onChange={(v) => onSave(unit.name, v)} label={`${unit.name} ${t('common.active')}`} />
    </li>
  )
}
