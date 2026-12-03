// Page controls for a server-paged list: "1–25 of 240", rows per page, first / previous / page numbers / next / last.
import { useTranslation } from 'react-i18next'
import { Icon } from './icons'

export function Pagination(props: {
  /** Zero-based page shown. */
  page: number
  size: number
  totalRows: number
  totalPages: number
  onPage: (page: number) => void
  onSize?: (size: number) => void
  sizes?: number[]
}) {
  const { t } = useTranslation()
  const { page, size, totalRows, totalPages } = props
  if (totalRows === 0) return null
  const first = page * size + 1
  const last = Math.min(totalRows, (page + 1) * size)
  // Up to five page numbers around the current one.
  const start = Math.max(0, Math.min(page - 2, totalPages - 5))
  const pages = Array.from({ length: Math.min(5, totalPages) }, (_, i) => start + i)
  return (
    <nav className="pf-pagination" aria-label={t('pagination.label')}>
      <span className="pf-pagination__count">{t('pagination.showing', { first, last, total: totalRows })}</span>
      {props.onSize && (
        <label className="pf-pagination__size">
          <span>{t('pagination.perPage')}</span>
          <select className="pf-select pf-select--sm" value={size} onChange={(e) => props.onSize?.(Number(e.target.value))}>
            {(props.sizes ?? [25, 50, 100]).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
      )}
      {totalPages > 1 && (
        <div className="pf-pagination__pages">
          <button type="button" className="pf-btn pf-btn--ghost pf-btn--sm pf-btn--icon" disabled={page === 0} onClick={() => props.onPage(0)} aria-label={t('pagination.first')}>
            «
          </button>
          <button type="button" className="pf-btn pf-btn--ghost pf-btn--sm pf-btn--icon" disabled={page === 0} onClick={() => props.onPage(page - 1)} aria-label={t('pagination.previous')}>
            <Icon.prev aria-hidden />
          </button>
          {pages.map((p) => (
            <button
              key={p}
              type="button"
              className={`pf-btn pf-btn--sm ${p === page ? 'pf-btn--primary' : 'pf-btn--ghost'}`}
              aria-current={p === page ? 'page' : undefined}
              aria-label={t('pagination.page', { n: p + 1 })}
              onClick={() => props.onPage(p)}
            >
              {p + 1}
            </button>
          ))}
          <button type="button" className="pf-btn pf-btn--ghost pf-btn--sm pf-btn--icon" disabled={page >= totalPages - 1} onClick={() => props.onPage(page + 1)} aria-label={t('pagination.next')}>
            <Icon.next aria-hidden />
          </button>
          <button type="button" className="pf-btn pf-btn--ghost pf-btn--sm pf-btn--icon" disabled={page >= totalPages - 1} onClick={() => props.onPage(totalPages - 1)} aria-label={t('pagination.last')}>
            »
          </button>
        </div>
      )}
    </nav>
  )
}
