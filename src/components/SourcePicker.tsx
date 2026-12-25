// Where a rice reading's sample was collected from. Normally "Mixed" (every source); when one source has a
// problem the QC person ticks only the ones the sample really came from, and the reading is then highlighted.
import * as Menu from '@radix-ui/react-dropdown-menu'
import { useTranslation } from 'react-i18next'
import type { Source } from '../lib/types'
import { Icon } from './icons'

export function SourcePicker(props: {
  id: string
  /** The parameter's label, for screen readers. */
  label: string
  /** Sources that are switched on, in list order. */
  sources: Source[]
  /** The chosen sources; undefined = mixed. */
  value: string[] | undefined
  onChange: (next: string[] | undefined) => void
  readOnly?: boolean
}) {
  const { t } = useTranslation()
  const { sources, value } = props
  const all = sources.map((s) => s.name)
  // Names chosen earlier that have since been switched off still show, so the choice is never silently lost.
  const names = [...all, ...(value ?? []).filter((n) => !all.includes(n))]
  const mixed = value === undefined
  // Ticked in the menu: nothing while mixed (only "Mixed" is ticked), else the sources picked.
  const chosen = mixed ? [] : value
  const summary = mixed ? t('sources.mixed') : t('sources.only', { names: chosen.join(', ') })

  // While mixed, clicking a source picks just that one; after that each click adds or removes one. Removing the last
  // one, or picking every source, is mixed again.
  const toggle = (name: string) => {
    const next = chosen.includes(name) ? chosen.filter((n) => n !== name) : names.filter((n) => n === name || chosen.includes(n))
    const isMixed = next.length === 0 || (next.length === all.length && all.every((n) => next.includes(n)))
    props.onChange(isMixed ? undefined : next)
  }

  // Every sourced reading shows its own picker. Until support / dev admin add sources for it, it is simply mixed.
  if (names.length === 0)
    return (
      <span className="pf-source pf-source--static pf-source--empty" title={t('sources.noneHelp')}>
        {t('sources.mixed')}
      </span>
    )
  if (props.readOnly)
    return (
      <span className="pf-source pf-source--static" data-not-mixed={mixed ? undefined : ''}>
        {summary}
      </span>
    )

  return (
    <Menu.Root modal={false}>
      <Menu.Trigger id={props.id} className="pf-source" data-not-mixed={mixed ? undefined : ''} aria-label={`${t('sources.pickerFor', { name: props.label })}: ${summary}`}>
        <span className="min-w-0 truncate">{summary}</span>
        <Icon.chevronDown aria-hidden width={14} height={14} className="flex-none opacity-70" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content className="pf-menu" align="start" sideOffset={4} collisionPadding={12}>
          <Menu.Label className="pf-menu__label">{t('sources.collectedFrom')}</Menu.Label>
          <Menu.CheckboxItem
            className="pf-menu__item"
            checked={mixed}
            onSelect={(e) => {
              e.preventDefault()
              props.onChange(undefined)
            }}
          >
            {t('sources.mixedAll')}
            <Menu.ItemIndicator className="pf-menu__check">
              <Icon.check aria-hidden />
            </Menu.ItemIndicator>
          </Menu.CheckboxItem>
          <Menu.Separator className="pf-menu__sep" />
          {names.map((name) => (
            <Menu.CheckboxItem
              key={name}
              className="pf-menu__item"
              checked={chosen.includes(name)}
              onSelect={(e) => {
                e.preventDefault()
                toggle(name)
              }}
            >
              {name}
              {!all.includes(name) && <span className="pf-menu__end">{t('sources.switchedOff')}</span>}
              <Menu.ItemIndicator className="pf-menu__check">
                <Icon.check aria-hidden />
              </Menu.ItemIndicator>
            </Menu.CheckboxItem>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  )
}
