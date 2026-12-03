// Small React wrappers around the PAFPL UI kit classes (src/styles/design-system/components.css).
import * as RadixDialog from '@radix-ui/react-dialog'
import * as RadixTooltip from '@radix-ui/react-tooltip'
import type { TFunction } from 'i18next'
import { useId, useRef, type ComponentType, type CSSProperties, type KeyboardEvent, type ReactNode, type SVGProps } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../lib/api'
import { addDays, todayISO } from '../lib/dates'
import type { ReportStatus } from '../lib/types'
import { Icon } from './icons'

type IconType = ComponentType<SVGProps<SVGSVGElement>>

export function errorMessage(err: unknown, t: TFunction): string {
  if (err instanceof ApiError) {
    if (err.status === 0) return t('errors.network')
    if (err.status === 403 && (!err.message || err.message.startsWith('HTTP ') || err.message === 'You do not have permission to do this')) return t('errors.forbidden')
    if (err.message && !err.message.startsWith('HTTP ')) return err.message
  }
  return t('errors.generic')
}

export function Spinner({ label }: { label?: string }) {
  return <span className="pf-spinner" role={label ? 'status' : undefined} aria-label={label} />
}

export function PageHeader(props: { eyebrow?: ReactNode; title: ReactNode; description?: ReactNode; actions?: ReactNode; size?: 'lg' }) {
  return (
    <header className={`pf-page-head pf-rise ${props.size === 'lg' ? 'pf-page-head--lg' : ''}`}>
      <div className="pf-page-head__text">
        {props.eyebrow && <div className="pf-eyebrow">{props.eyebrow}</div>}
        <h1 className="pf-page-head__title">{props.title}</h1>
        {props.description && <p className="pf-page-head__desc">{props.description}</p>}
      </div>
      {props.actions && <div className="pf-page-head__actions">{props.actions}</div>}
    </header>
  )
}

export function Field(props: { label: ReactNode; hint?: ReactNode; error?: ReactNode; htmlFor?: string; children: ReactNode; className?: string }) {
  return (
    <div className={`pf-field ${props.className ?? ''}`}>
      <label className="pf-field__label" htmlFor={props.htmlFor}>
        {props.label}
      </label>
      {props.children}
      {props.error ? (
        <span className="pf-field__error" role="alert">
          {props.error}
        </span>
      ) : (
        props.hint && <span className="pf-field__hint">{props.hint}</span>
      )}
    </div>
  )
}

export interface SegmentOption<T extends string> {
  value: T
  label: ReactNode
  icon?: IconType
  title?: string
}

/** A radio group drawn as a segmented control; arrow keys move the choice. */
export function Segmented<T extends string>(props: {
  value: T
  options: ReadonlyArray<SegmentOption<T>>
  onChange: (value: T, event: { x: number; y: number }) => void
  label: string
  size?: 'sm' | 'md'
  block?: boolean
  className?: string
  disabled?: boolean
}) {
  const refs = useRef<Array<HTMLButtonElement | null>>([])
  const index = Math.max(0, props.options.findIndex((o) => o.value === props.value))

  function choose(i: number, el?: HTMLElement | null) {
    const option = props.options[(i + props.options.length) % props.options.length]
    const rect = el?.getBoundingClientRect()
    props.onChange(option.value, { x: rect ? rect.left + rect.width / 2 : window.innerWidth / 2, y: rect ? rect.top + rect.height / 2 : 0 })
  }

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    let next = -1
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = index + 1
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = index - 1
    if (next === -1) return
    e.preventDefault()
    const i = (next + props.options.length) % props.options.length
    refs.current[i]?.focus()
    choose(i, refs.current[i])
  }

  return (
    <div
      className={`pf-seg ${props.size === 'sm' ? 'pf-seg--sm' : ''} ${props.block ? 'pf-seg--block' : ''} ${props.className ?? ''}`}
      role="radiogroup"
      aria-label={props.label}
    >
      {props.options.map((o, i) => {
        const OptionIcon = o.icon
        const checked = o.value === props.value
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            className="pf-seg__btn"
            title={o.title}
            disabled={props.disabled}
            onClick={(e) => choose(i, e.currentTarget)}
            onKeyDown={onKeyDown}
          >
            {OptionIcon && <OptionIcon aria-hidden />}
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

export function Switch(props: { checked: boolean; onChange: (next: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={props.checked}
      aria-label={props.label}
      className="pf-switch"
      disabled={props.disabled}
      onClick={() => props.onChange(!props.checked)}
    />
  )
}

export function StatusChip({ status }: { status: ReportStatus | 'NEW' }) {
  const { t } = useTranslation()
  if (status === 'SUBMITTED')
    return (
      <span className="pf-chip pf-chip--ok">
        <Icon.check aria-hidden />
        {t('status.SUBMITTED')}
      </span>
    )
  if (status === 'DRAFT')
    return (
      <span className="pf-chip pf-chip--accent">
        {t('status.DRAFT')}
      </span>
    )
  return <span className="pf-chip pf-chip--outline">{t('status.NEW')}</span>
}

/** "3 out of limit" in red, or "within limits" in green (or a dash when quiet). */
export function FlagChip({ count, quiet = false }: { count: number; quiet?: boolean }) {
  const { t } = useTranslation()
  if (count > 0)
    return (
      <span className="pf-chip pf-chip--flag">
        <Icon.flag aria-hidden />
        {t('entry.outOfLimit', { count })}
      </span>
    )
  if (quiet) return <span className="pf-faint">—</span>
  return (
    <span className="pf-chip pf-chip--ok">
      {t('entry.withinLimits')}
    </span>
  )
}

export function Empty(props: { icon?: IconType; title: ReactNode; text?: ReactNode; action?: ReactNode }) {
  const EmptyIcon = props.icon ?? Icon.lab
  return (
    <div className="pf-empty">
      <span className="pf-empty__icon">
        <EmptyIcon aria-hidden />
      </span>
      <div className="pf-empty__title">{props.title}</div>
      {props.text && <p className="pf-empty__text">{props.text}</p>}
      {props.action}
    </div>
  )
}

export function Skeleton({ className, style }: { className?: string; style?: CSSProperties }) {
  return <span className={`pf-skeleton ${className ?? ''}`} style={style} aria-hidden />
}

export function Tip({ content, children, side = 'top' }: { content: ReactNode; children: ReactNode; side?: 'top' | 'bottom' | 'left' | 'right' }) {
  return (
    <RadixTooltip.Root delayDuration={250}>
      <RadixTooltip.Trigger asChild>{children}</RadixTooltip.Trigger>
      <RadixTooltip.Portal>
        <RadixTooltip.Content className="pf-tooltip" side={side} sideOffset={6}>
          {content}
        </RadixTooltip.Content>
      </RadixTooltip.Portal>
    </RadixTooltip.Root>
  )
}

/** Accessible modal dialog (Radix) styled by the kit. */
export function Modal(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  description?: ReactNode
  icon?: IconType
  tone?: 'danger' | 'flag'
  size?: 'md' | 'lg'
  children?: ReactNode
  footer?: ReactNode
}) {
  const { t } = useTranslation()
  const ModalIcon = props.icon
  return (
    <RadixDialog.Root open={props.open} onOpenChange={props.onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="pf-overlay" />
        <RadixDialog.Content className={`pf-dialog ${props.size === 'lg' ? 'pf-dialog--lg' : ''}`}>
          <div className="pf-dialog__header">
            {ModalIcon && (
              <span className="pf-dialog__icon" data-tone={props.tone}>
                <ModalIcon aria-hidden />
              </span>
            )}
            <div className="min-w-0">
              <RadixDialog.Title className="pf-dialog__title">{props.title}</RadixDialog.Title>
              {props.description ? (
                <RadixDialog.Description className="pf-dialog__desc">{props.description}</RadixDialog.Description>
              ) : (
                <RadixDialog.Description className="pf-sr-only">{typeof props.title === 'string' ? props.title : ''}</RadixDialog.Description>
              )}
            </div>
            <RadixDialog.Close className="pf-btn pf-btn--ghost pf-btn--icon pf-btn--sm pf-dialog__close" aria-label={t('common.close')}>
              <Icon.close aria-hidden />
            </RadixDialog.Close>
          </div>
          {props.children && <div className="pf-dialog__body">{props.children}</div>}
          {props.footer && <div className="pf-dialog__footer">{props.footer}</div>}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  )
}

export function ConfirmDialog(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  body?: ReactNode
  confirmLabel: ReactNode
  tone?: 'danger' | 'primary'
  icon?: IconType
  busy?: boolean
  onConfirm: () => void
  children?: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <Modal
      open={props.open}
      onOpenChange={(o) => !props.busy && props.onOpenChange(o)}
      title={props.title}
      description={props.body}
      icon={props.icon}
      tone={props.tone === 'danger' ? 'danger' : undefined}
      footer={
        <>
          <button type="button" className="pf-btn" onClick={() => props.onOpenChange(false)} disabled={props.busy}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className={`pf-btn ${props.tone === 'danger' ? 'pf-btn--danger' : 'pf-btn--primary'}`}
            onClick={props.onConfirm}
            disabled={props.busy}
            autoFocus
          >
            {props.busy && <Spinner />}
            {props.confirmLabel}
          </button>
        </>
      }
    >
      {props.children}
    </Modal>
  )
}

/** ‹ date › with a Today shortcut. Future dates are not offered. */
export function DateStepper(props: { value: string; onChange: (iso: string) => void; label: string; max?: string }) {
  const { t } = useTranslation()
  const id = useId()
  const max = props.max ?? todayISO()
  const atMax = props.value >= max
  return (
    <div className="pf-field">
      <label className="pf-field__label" htmlFor={id}>
        {props.label}
      </label>
      <div className="flex items-center gap-1">
        <button type="button" className="pf-btn pf-btn--icon" onClick={() => props.onChange(addDays(props.value, -1))} aria-label={t('common.previousDay')}>
          <Icon.prev aria-hidden />
        </button>
        <input
          id={id}
          type="date"
          className="pf-input w-[10.5rem]"
          value={props.value}
          max={max}
          onChange={(e) => e.target.value && props.onChange(e.target.value > max ? max : e.target.value)}
        />
        <button
          type="button"
          className="pf-btn pf-btn--icon"
          onClick={() => props.onChange(addDays(props.value, 1))}
          aria-label={t('common.nextDay')}
          disabled={atMax}
        >
          <Icon.next aria-hidden />
        </button>
        {props.value !== max && (
          <button type="button" className="pf-btn pf-btn--ghost pf-btn--sm" onClick={() => props.onChange(max)}>
            {t('common.today')}
          </button>
        )}
      </div>
    </div>
  )
}
