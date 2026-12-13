// "Done" confirmation in the style of a payment-successful screen: a green circle that draws itself, a tick, a short
// title and the details of what was saved. Closed with Done, Escape or a click outside.
import * as RadixDialog from '@radix-ui/react-dialog'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

export function SuccessDialog(props: {
  open: boolean
  onClose: () => void
  title: ReactNode
  /** One line under the title, e.g. the truck number. */
  subtitle?: ReactNode
  /** Details (a list of what was saved, the time …). */
  children?: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <RadixDialog.Root open={props.open} onOpenChange={(o) => !o && props.onClose()}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="pf-overlay" />
        <RadixDialog.Content className="pf-dialog pf-success" aria-describedby={undefined}>
          <div className="pf-success__mark" aria-hidden>
            <svg viewBox="0 0 52 52">
              <circle className="pf-success__circle" cx="26" cy="26" r="24" />
              <path className="pf-success__tick" d="M15 27.5 L22.5 35 L37.5 19" />
            </svg>
          </div>
          <RadixDialog.Title className="pf-success__title">{props.title}</RadixDialog.Title>
          {props.subtitle && <p className="pf-success__subtitle">{props.subtitle}</p>}
          {props.children && <div className="pf-success__details">{props.children}</div>}
          <button type="button" className="pf-btn pf-btn--primary pf-btn--lg pf-btn--block" onClick={props.onClose} autoFocus>
            {t('common.done')}
          </button>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  )
}
