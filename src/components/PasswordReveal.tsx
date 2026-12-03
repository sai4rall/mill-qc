// Shows a generated password once (new account or reset), with a copy button.
import type { TFunction } from 'i18next'
import { useState } from 'react'
import { Icon } from './icons'
import { Modal } from './ui'

export function PasswordReveal({ name, password, onClose, t }: { name: string; password: string; onClose: () => void; t: TFunction }) {
  const [copied, setCopied] = useState(false)
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={t('settings.passwordTitle', { name })}
      description={t('settings.passwordBody')}
      icon={Icon.shield}
      footer={
        <button type="button" className="pf-btn pf-btn--primary" onClick={onClose}>
          {t('common.close')}
        </button>
      }
    >
      <div className="pf-secret">
        <code className="pf-num">{password}</code>
        <button
          type="button"
          className="pf-btn pf-btn--sm"
          onClick={() => {
            void navigator.clipboard?.writeText(password).then(() => setCopied(true))
          }}
        >
          {copied ? <Icon.check aria-hidden /> : <Icon.copy aria-hidden />} {copied ? t('common.copied') : t('common.copy')}
        </button>
      </div>
    </Modal>
  )
}
