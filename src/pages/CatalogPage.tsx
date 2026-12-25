// Support (and dev admins), inside the organization they opened: its units and their lines (rice mills, dryer
// lines), the varieties offered while recording, and where each rice reading's sample can be collected from.
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/auth'
import { Icon } from '../components/icons'
import { Empty, errorMessage, PageHeader, Skeleton } from '../components/ui'
import { LinesTab, UnitsTab } from '../components/UnitsAndLines'
import { ProcessesTab, SourcesTab, VarietiesTab } from '../components/Varieties'
import { useMasters } from '../lib/masters'

const TABS = ['units', 'lines', 'processes', 'varieties', 'sources'] as const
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
    processes: { label: t('catalog.tabProcesses'), icon: Icon.lists },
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
        ) : tab === 'processes' ? (
          <ProcessesTab masters={masters.data} t={t} />
        ) : tab === 'varieties' ? (
          <VarietiesTab masters={masters.data} t={t} />
        ) : (
          <SourcesTab masters={masters.data} t={t} />
        )}
      </div>
    </>
  )
}
