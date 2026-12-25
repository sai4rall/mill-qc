// Pieces shared by the rice and paraboil entry pages: the save indicator, the status alerts and the
// submit / reopen / delete actions.
import * as Menu from '@radix-ui/react-dropdown-menu'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { SaveState } from '../lib/autosave'
import { formatDateTime, formatTime } from '../lib/dates'
import { lookupNames } from '../lib/masters'
import type { Audit, Masters, ReportStatus } from '../lib/types'
import { Icon } from './icons'
import { ConfirmDialog, errorMessage, FlagChip, Spinner, Tip } from './ui'

export function SaveIndicator({ state, onRetry }: { state: SaveState; onRetry: () => void }) {
  const { t } = useTranslation()
  if (state.phase === 'idle') return null
  if (state.phase === 'saving')
    return (
      <span className="pf-save" data-phase="saving" role="status">
        <Spinner /> {t('entry.saving')}
      </span>
    )
  if (state.phase === 'saved')
    return (
      <span className="pf-save" data-phase="saved" role="status">
        <Icon.saved aria-hidden />
        {t('entry.saved', { time: state.at ? formatTime(`${String(state.at.getHours()).padStart(2, '0')}:${String(state.at.getMinutes()).padStart(2, '0')}`) : '' })}
      </span>
    )
  if (state.phase === 'dirty')
    return (
      <span className="pf-save" data-phase="dirty" role="status">
        <span className="pf-dot pf-dot--warn" /> {t('entry.unsaved')}
      </span>
    )
  const reason = state.phase === 'blocked' ? state.message : errorMessage(state.error, t)
  return (
    <span className="pf-save" data-phase="error" role="alert">
      <Tip content={reason}>
        <span className="inline-flex items-center gap-1.5">
          <Icon.offline aria-hidden /> {t('entry.saveFailed')}
        </span>
      </Tip>
      {state.phase === 'error' && (
        <button type="button" className="pf-btn pf-btn--sm" onClick={onRetry}>
          {t('entry.saveNow')}
        </button>
      )}
    </span>
  )
}

export function LockedAlert({ audit, lang }: { audit: Audit; lang: string }) {
  const { t } = useTranslation()
  return (
    <div className="pf-alert pf-alert--ok pf-rise">
      <Icon.lock aria-hidden />
      <div className="pf-alert__body">
        <div className="pf-alert__title">{t('entry.lockedTitle')}</div>
        {audit.submittedBy
          ? t('entry.lockedBody', { name: audit.submittedBy, time: formatDateTime(audit.submittedAt, lang) })
          : t('entry.lockedBodyNoName')}
      </div>
    </div>
  )
}

export function ViewerAlert() {
  const { t } = useTranslation()
  return (
    <div className="pf-alert pf-alert--info pf-rise">
      <Icon.show aria-hidden />
      <div className="pf-alert__body">
        <div className="pf-alert__title">{t('entry.viewerTitle')}</div>
        {t('entry.viewerBody')}
      </div>
    </div>
  )
}

interface ActionsProps {
  status: ReportStatus | null
  canEdit: boolean
  isAdmin: boolean
  hasReport: boolean
  outOfLimit: number
  summary: string
  /** Saves pending edits first; false when they could not be saved. */
  flush: () => Promise<boolean>
  onSubmit: () => Promise<void>
  onReopen: () => Promise<void>
  onDelete: () => Promise<void>
  onView: () => void
  onExcel: () => Promise<void>
  onPdf: () => Promise<void>
}

/** Submit / Reopen, View report and a menu with the downloads and Delete. */
export function ReportActions(p: ActionsProps) {
  const { t } = useTranslation()
  const [dialog, setDialog] = useState<'submit' | 'reopen' | 'delete' | null>(null)
  const [busy, setBusy] = useState(false)

  async function run(action: () => Promise<void>) {
    setBusy(true)
    try {
      await action()
      setDialog(null)
    } finally {
      setBusy(false)
    }
  }

  async function openSubmit() {
    if (await p.flush()) setDialog('submit')
  }

  const draft = p.status === 'DRAFT'
  const submitted = p.status === 'SUBMITTED'

  return (
    <>
      {p.hasReport && (
        <button type="button" className="pf-btn" onClick={p.onView}>
          <Icon.reports aria-hidden />
          <span className="max-sm:hidden">{t('entry.viewSheet')}</span>
        </button>
      )}
      {p.canEdit && draft && (
        <button type="button" className="pf-btn pf-btn--primary" onClick={openSubmit}>
          <Icon.submit aria-hidden />
          {t('entry.submit')}
        </button>
      )}
      {p.isAdmin && submitted && (
        <button type="button" className="pf-btn pf-btn--accent" onClick={() => setDialog('reopen')}>
          <Icon.reopen aria-hidden />
          {t('entry.reopen')}
        </button>
      )}
      {p.hasReport && (
        <Menu.Root>
          <Menu.Trigger className="pf-btn pf-btn--icon" aria-label={t('common.more')}>
            <Icon.more aria-hidden />
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Content className="pf-menu" align="end" sideOffset={6}>
              <Menu.Item className="pf-menu__item" onSelect={() => void p.onExcel()}>
                <Icon.excel aria-hidden />
                {t('common.downloadExcel')}
              </Menu.Item>
              <Menu.Item className="pf-menu__item" onSelect={() => void p.onPdf()}>
                <Icon.pdf aria-hidden />
                {t('common.downloadPdf')}
              </Menu.Item>
              {p.canEdit && (draft || p.isAdmin) && (
                <>
                  <Menu.Separator className="pf-menu__sep" />
                  <Menu.Item className="pf-menu__item pf-menu__item--danger" onSelect={() => setDialog('delete')}>
                    <Icon.remove aria-hidden />
                    {t('entry.deleteDraft')}
                  </Menu.Item>
                </>
              )}
            </Menu.Content>
          </Menu.Portal>
        </Menu.Root>
      )}

      <ConfirmDialog
        open={dialog === 'submit'}
        onOpenChange={(o) => !o && setDialog(null)}
        title={t('entry.submitTitle')}
        body={t('entry.submitBody')}
        confirmLabel={t('entry.submit')}
        icon={p.outOfLimit > 0 ? Icon.flag : Icon.submit}
        busy={busy}
        onConfirm={() => void run(p.onSubmit)}
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="pf-chip pf-chip--outline pf-chip--lg">{p.summary}</span>
          <FlagChip count={p.outOfLimit} />
        </div>
        {p.outOfLimit > 0 && (
          <div className="pf-alert pf-alert--flag">
            <Icon.warn aria-hidden />
            <div className="pf-alert__body">{t('entry.submitFlagged', { count: p.outOfLimit })}</div>
          </div>
        )}
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === 'reopen'}
        onOpenChange={(o) => !o && setDialog(null)}
        title={t('entry.reopenTitle')}
        body={t('entry.reopenBody')}
        confirmLabel={t('entry.reopen')}
        icon={Icon.unlock}
        busy={busy}
        onConfirm={() => void run(p.onReopen)}
      />
      <ConfirmDialog
        open={dialog === 'delete'}
        onOpenChange={(o) => !o && setDialog(null)}
        title={t('entry.deleteTitle')}
        body={t('entry.deleteBody')}
        confirmLabel={t('common.delete')}
        tone="danger"
        icon={Icon.remove}
        busy={busy}
        onConfirm={() => void run(p.onDelete)}
      />
    </>
  )
}

/** Plain-language list of the flagged readings under a grid (colour is never the only signal). */
export function FlagList({ items }: { items: string[] }) {
  const { t } = useTranslation()
  if (items.length === 0) return null
  return (
    <p className="pf-flaglist">
      <Icon.flag aria-hidden />
      <strong>{t('entry.flaggedList')}</strong> {items.join(' · ')}
    </p>
  )
}

/** Suggestions for the variety / operator / QC supervisor cells (<input list="dl-…">). */
export function PickLists({ masters }: { masters: Masters | undefined }) {
  return (
    <>
      {(['VARIETY', 'OPERATOR', 'SUPERVISOR'] as const).map((kind) => (
        <datalist key={kind} id={`dl-${kind}`}>
          {lookupNames(masters, kind).map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      ))}
    </>
  )
}
