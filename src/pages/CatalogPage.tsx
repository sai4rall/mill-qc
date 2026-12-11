// Support (and dev admins), inside the organization they opened: its units and their lines (rice mills, dryer
// lines), the varieties offered while recording, and where each rice reading's sample can be collected from.
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { TFunction } from 'i18next'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/auth'
import { Icon } from '../components/icons'
import { toast } from '../components/toast'
import { Empty, errorMessage, PageHeader, Skeleton, Switch } from '../components/ui'
import { LinesTab, UnitsTab } from '../components/UnitsAndLines'
import { api } from '../lib/api'
import { mastersKey, riceLabel, sourcesOf, useMasters } from '../lib/masters'
import { checkLabel, LABEL_CHARS } from '../lib/validation'
import type { Lookup, Masters, Param, Source } from '../lib/types'

const TABS = ['units', 'lines', 'varieties', 'sources'] as const
type Tab = (typeof TABS)[number]

export default function CatalogPage() {
  const { t } = useTranslation()
  const { org } = useAuth()
  const masters = useMasters()
  const [search, setSearch] = useSearchParams()
  const param = search.get('tab') as Tab | null
  const tab: Tab = param && (TABS as readonly string[]).includes(param) ? param : 'units'
  const tabs: Record<Tab, { label: string; icon: typeof Icon.lists }> = {
    units: { label: t('settings.tabUnits'), icon: Icon.unit },
    lines: { label: t('settings.tabLines'), icon: Icon.lines },
    varieties: { label: t('catalog.tabVarieties'), icon: Icon.lists },
    sources: { label: t('catalog.tabSources'), icon: Icon.lines },
  }
  return (
    <>
      <PageHeader eyebrow={`${t('roles.SUPPORT')} · ${org?.name ?? ''}`} title={t('catalog.title')} description={t('catalog.subtitle')} />
      <div className="pf-tabs pf-rise-2" role="tablist" aria-label={t('catalog.title')}>
        {TABS.map((id) => {
          const TabIcon = tabs[id].icon
          return (
            <button key={id} type="button" role="tab" id={`tab-${id}`} aria-selected={tab === id} aria-controls={`panel-${id}`} className="pf-tab" onClick={() => setSearch({ tab: id }, { replace: true })}>
              <TabIcon aria-hidden /> {tabs[id].label}
            </button>
          )
        })}
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="flex flex-col gap-5 pf-rise-3">
        {masters.isError ? (
          <Empty icon={Icon.error} title={t('errors.loadFailed')} text={errorMessage(masters.error, t)} />
        ) : !masters.data ? (
          <Skeleton style={{ height: '24rem', borderRadius: 'var(--pf-radius-card)' }} />
        ) : tab === 'units' ? (
          <UnitsTab masters={masters.data} t={t} />
        ) : tab === 'lines' ? (
          <LinesTab masters={masters.data} t={t} />
        ) : tab === 'varieties' ? (
          <VarietiesTab masters={masters.data} t={t} />
        ) : (
          <SourcesTab masters={masters.data} t={t} />
        )}
      </div>
    </>
  )
}

function useRefresh() {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: mastersKey })
}

// ------------------------------------------------------------------ varieties

function VarietiesTab({ masters, t }: { masters: Masters; t: TFunction }) {
  const items = masters.lookups.filter((l) => l.kind === 'VARIETY')
  const refresh = useRefresh()
  const save = useMutation({
    mutationFn: (body: { id?: number; name: string; active: boolean }) =>
      body.id ? api.put<Lookup>(`/catalog/varieties/${body.id}`, { name: body.name, active: body.active }) : api.post<Lookup>('/catalog/varieties', { name: body.name, active: true }),
    onSuccess: (item) => {
      void refresh()
      toast.ok(t(item.active ? 'catalog.savedOn' : 'catalog.savedOff', { name: item.name }))
    },
    onError: (err) => toast.error(errorMessage(err, t)),
  })
  return (
    <>
      <p className="pf-muted text-sm">{t('catalog.varietiesIntro')}</p>
      <NameList
        title={t('catalog.tabVarieties')}
        items={items.map((i) => ({ id: i.id, name: i.name, active: i.active }))}
        max={100}
        renamable
        onSave={(body) => save.mutateAsync(body).then(() => undefined)}
        pending={save.isPending}
        t={t}
      />
    </>
  )
}

// ------------------------------------------------------------------ sample sources

function SourcesTab({ masters, t }: { masters: Masters; t: TFunction }) {
  const params = masters.riceParams.filter((p) => p.sourced)
  return (
    <>
      <p className="pf-muted text-sm">{t('catalog.sourcesIntro')}</p>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 xl:grid-cols-3">
        {params.map((p) => (
          <SourceCard key={p.key} param={p} sources={sourcesOf(masters, p.key, true)} t={t} />
        ))}
      </div>
    </>
  )
}

function SourceCard({ param, sources, t }: { param: Param; sources: Source[]; t: TFunction }) {
  const refresh = useRefresh()
  const save = useMutation({
    mutationFn: (body: { id?: number; name: string; active: boolean }) => {
      const existing = sources.find((s) => s.id === body.id)
      const payload = { parameter: param.key, name: body.name, active: body.active, sortOrder: existing?.sortOrder ?? sources.length + 1 }
      return body.id ? api.put<Source>(`/catalog/sources/${body.id}`, payload) : api.post<Source>('/catalog/sources', payload)
    },
    onSuccess: (s) => {
      void refresh()
      toast.ok(t(s.active ? 'catalog.savedOn' : 'catalog.savedOff', { name: s.name }))
    },
    onError: (err) => toast.error(errorMessage(err, t)),
  })
  return (
    <NameList
      title={riceLabel(t, param)}
      items={sources.map((s) => ({ id: s.id, name: s.name, active: s.active }))}
      max={50}
      empty={t('catalog.noSources')}
      onSave={(body) => save.mutateAsync(body).then(() => undefined)}
      pending={save.isPending}
      t={t}
      keepOrder
    />
  )
}

// ------------------------------------------------------------------ a card with names, on/off switches and an add box

interface Item {
  id: number
  name: string
  active: boolean
}

function NameList(props: {
  title: string
  items: Item[]
  max: number
  renamable?: boolean
  keepOrder?: boolean
  empty?: string
  onSave: (body: { id?: number; name: string; active: boolean }) => Promise<void>
  pending: boolean
  t: TFunction
}) {
  const { t } = props
  const [name, setName] = useState('')
  const [editing, setEditing] = useState<{ id: number; name: string } | null>(null)
  const sorted = props.keepOrder ? props.items : [...props.items].sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name))
  const run = (body: { id?: number; name: string; active: boolean }, after?: () => void) =>
    void props.onSave(body).then(after, () => undefined)
  return (
    <section className="pf-card flex flex-col">
      <header className="pf-card__header">
        <h2 className="pf-card__title">{props.title}</h2>
        <span className="pf-chip" title={t('catalog.onCount')}>
          {props.items.filter((i) => i.active).length} / {props.items.length}
        </span>
      </header>
      {sorted.length === 0 && props.empty && <p className="pf-muted px-[var(--pf-card-pad)] pt-3 text-sm">{props.empty}</p>}
      <ul className="pf-namelist">
        {sorted.map((item) => (
          <li key={item.id} className={item.active ? '' : 'opacity-55'}>
            {editing?.id === item.id ? (
              <form
                className="flex flex-1 gap-2"
                onSubmit={(e) => {
                  e.preventDefault()
                  const problem = checkLabel(editing.name, t, props.max)
                  if (problem) return void toast.error(problem)
                  run({ id: item.id, name: editing.name.trim(), active: item.active }, () => setEditing(null))
                }}
              >
                <input className="pf-input pf-input--sm" value={editing.name} maxLength={props.max} onChange={(e) => LABEL_CHARS.test(e.target.value) && setEditing({ ...editing, name: e.target.value })} autoFocus aria-label={t('common.name')} />
                <button type="submit" className="pf-btn pf-btn--primary pf-btn--sm pf-btn--icon" aria-label={t('common.save')}>
                  <Icon.check aria-hidden />
                </button>
                <button type="button" className="pf-btn pf-btn--ghost pf-btn--sm pf-btn--icon" onClick={() => setEditing(null)} aria-label={t('common.cancel')}>
                  <Icon.close aria-hidden />
                </button>
              </form>
            ) : (
              <>
                <span className="flex-1 truncate">{item.name}</span>
                {!item.active && <span className="pf-chip">{t('catalog.off')}</span>}
                {props.renamable && (
                  <button type="button" className="pf-btn pf-btn--ghost pf-btn--sm pf-btn--icon" onClick={() => setEditing({ id: item.id, name: item.name })} aria-label={`${t('common.edit')} ${item.name}`}>
                    <Icon.edit aria-hidden />
                  </button>
                )}
                <Switch checked={item.active} disabled={props.pending} onChange={(v) => run({ id: item.id, name: item.name, active: v })} label={`${item.name}: ${item.active ? t('catalog.turnOff') : t('catalog.turnOn')}`} />
              </>
            )}
          </li>
        ))}
      </ul>
      <form
        className="mt-auto flex gap-2 border-t border-[var(--pf-line)] p-[var(--pf-card-pad)]"
        onSubmit={(e) => {
          e.preventDefault()
          if (!name.trim()) return
          const problem = checkLabel(name, t, props.max)
          if (problem) return void toast.error(problem)
          run({ name: name.trim(), active: true }, () => setName(''))
        }}
      >
        <input className="pf-input pf-input--sm" placeholder={t('settings.addName')} aria-label={`${props.title}: ${t('settings.addName')}`} value={name} onChange={(e) => LABEL_CHARS.test(e.target.value) && setName(e.target.value)} maxLength={props.max} />
        <button type="submit" className="pf-btn pf-btn--sm" disabled={!name.trim() || props.pending}>
          <Icon.add aria-hidden /> {t('common.add')}
        </button>
      </form>
    </section>
  )
}
