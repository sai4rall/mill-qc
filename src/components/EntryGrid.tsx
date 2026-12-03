import { memo, useRef, type ClipboardEvent, type KeyboardEvent, type ReactNode } from 'react'
import { useMediaQuery } from '../lib/hooks'
import { parseClipboardGrid } from '../lib/quality'
import { Icon } from './icons'

export interface GridColumn {
  key: string
  header: string
  /** Full name, used for screen readers and on the phone layout. */
  name: string
  kind: 'number' | 'text' | 'time'
  group?: { id: string; label: string } | null
  size?: 'xs' | 'text' | 'wide'
  listId?: string
  placeholder?: string
}

export interface CellState {
  flag?: 'low' | 'high' | null
  invalid?: boolean
  tip?: string
}

export interface CellChange {
  row: number
  key: string
  value: string
}

export interface EntryGridProps {
  /** Prefix for input ids; must be unique on the page. */
  id: string
  columns: ReadonlyArray<GridColumn>
  rowCount: number
  /** What the sticky first column shows: a time input (rice) or a fixed label such as the serial number. */
  rowHead: { header: string; editable?: GridColumn; label: (row: number) => string }
  getValue: (row: number, key: string) => string
  cellState: (row: number, key: string) => CellState
  onChange: (changes: CellChange[]) => void
  onBlurCell?: (row: number, key: string) => void
  footer?: { label: string; values: Record<string, string> }
  readOnly?: boolean
  onAddRow?: () => void
  onRemoveRow?: (row: number) => void
  removeLabel?: string
  /** Text for the row's screen-reader labels, e.g. "RM-1 09:00". */
  rowName: (row: number) => string
}

function cellId(grid: string, row: number, col: number) {
  return `${grid}-r${row}-c${col}`
}

/**
 * A spreadsheet-like grid for quality readings: arrow keys and Enter move between cells, a block copied from
 * Excel pastes across cells, out-of-limit cells turn yellow with a corner mark. On phones it becomes one card
 * per row.
 */
function EntryGridImpl(props: EntryGridProps) {
  const narrow = useMediaQuery('(max-width: 40rem)')
  const pendingFocus = useRef<{ row: number; col: number } | null>(null)
  const editable: GridColumn[] = props.rowHead.editable ? [props.rowHead.editable, ...props.columns] : [...props.columns]

  function focusCell(row: number, col: number): boolean {
    const el = document.getElementById(cellId(props.id, row, col)) as HTMLInputElement | null
    if (!el) return false
    el.focus()
    el.select()
    return true
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>, row: number, col: number) {
    const input = e.currentTarget
    const len = input.value.length
    const start = input.selectionStart ?? 0
    const end = input.selectionEnd ?? 0
    const whole = start === 0 && end === len
    const usesList = !!editable[col]?.listId
    switch (e.key) {
      case 'ArrowUp':
        if (usesList && len > 0) return
        if (focusCell(row - 1, col)) e.preventDefault()
        return
      case 'ArrowDown':
        if (usesList && len > 0) return
        if (focusCell(row + 1, col)) e.preventDefault()
        return
      case 'ArrowLeft':
        if ((start === 0 && end === 0) || whole) {
          if (focusCell(row, col - 1)) e.preventDefault()
        }
        return
      case 'ArrowRight':
        if ((start === len && end === len) || whole) {
          if (focusCell(row, col + 1)) e.preventDefault()
        }
        return
      case 'Enter': {
        e.preventDefault()
        const target = e.shiftKey ? row - 1 : row + 1
        if (focusCell(target, col)) return
        if (!e.shiftKey && target === props.rowCount && props.onAddRow && !props.readOnly) {
          pendingFocus.current = { row: target, col }
          props.onAddRow()
          requestAnimationFrame(() => {
            const p = pendingFocus.current
            if (p) focusCell(p.row, p.col)
            pendingFocus.current = null
          })
        }
        return
      }
      default:
    }
  }

  function onPaste(e: ClipboardEvent<HTMLInputElement>, row: number, col: number) {
    if (props.readOnly) return
    const text = e.clipboardData.getData('text/plain')
    if (!text.includes('\t') && !text.includes('\n')) return
    e.preventDefault()
    const changes: CellChange[] = []
    parseClipboardGrid(text).forEach((cells, dr) => {
      cells.forEach((value, dc) => {
        const column = editable[col + dc]
        if (column) changes.push({ row: row + dr, key: column.key, value: value.trim() })
      })
    })
    props.onChange(changes)
  }

  function inputFor(column: GridColumn, row: number, col: number, state: CellState, className: string) {
    const value = props.getValue(row, column.key)
    const describe = state.tip ? `, ${state.tip}` : ''
    return (
      <input
        id={cellId(props.id, row, col)}
        className={className}
        value={value}
        readOnly={props.readOnly}
        inputMode={column.kind === 'number' ? 'decimal' : column.kind === 'time' ? 'numeric' : 'text'}
        autoComplete="off"
        spellCheck={false}
        list={column.listId}
        placeholder={column.placeholder}
        aria-label={`${props.rowName(row)} ${column.name}${describe}`}
        aria-invalid={state.invalid || undefined}
        onChange={(e) => props.onChange([{ row, key: column.key, value: e.target.value }])}
        onBlur={() => props.onBlurCell?.(row, column.key)}
        onFocus={(e) => e.currentTarget.select()}
        onKeyDown={(e) => onKeyDown(e, row, col)}
        onPaste={(e) => onPaste(e, row, col)}
      />
    )
  }

  const rows = Array.from({ length: props.rowCount }, (_, i) => i)

  if (narrow) {
    return (
      <div className="pf-readings">
        {rows.map((row) => (
          <div className="pf-reading" key={row}>
            <div className="pf-reading__head">
              <span>
                {props.rowHead.header} {props.rowHead.editable ? props.getValue(row, props.rowHead.editable.key) || '—' : props.rowHead.label(row)}
              </span>
              {props.onRemoveRow && !props.readOnly && (
                <button type="button" className="pf-btn pf-btn--quiet-danger pf-btn--icon pf-btn--sm" onClick={() => props.onRemoveRow?.(row)} aria-label={props.removeLabel}>
                  <Icon.remove aria-hidden />
                </button>
              )}
            </div>
            <div className="pf-reading__body">
              {editable.map((column, col) => {
                const state = props.cellState(row, column.key)
                return (
                  <label
                    key={column.key}
                    className={`pf-reading__field ${column.size === 'wide' ? 'pf-reading__field--wide' : ''}`}
                    data-flag={state.flag || undefined}
                    data-invalid={state.invalid || undefined}
                  >
                    {column.name}
                    {inputFor(column, row, col, state, `pf-input pf-input--sm ${column.kind === 'number' ? 'pf-input--num' : ''}`)}
                    {state.tip && <span className="pf-field__hint">{state.tip}</span>}
                  </label>
                )
              })}
            </div>
          </div>
        ))}
        {props.footer && (
          <div className="pf-reading">
            <div className="pf-reading__head">{props.footer.label}</div>
            <div className="pf-reading__body">
              {props.columns
                .filter((c) => props.footer?.values[c.key])
                .map((c) => (
                  <div key={c.key} className="pf-reading__field">
                    {c.name}
                    <strong className="pf-num text-[var(--pf-ink)]">{props.footer?.values[c.key]}</strong>
                  </div>
                ))}
            </div>
          </div>
        )}
      </div>
    )
  }

  // Two header rows when any column belongs to a merged group.
  const hasGroups = props.columns.some((c) => c.group)
  const headGroups: Array<{ id: string; label: string | null; span: number; first: GridColumn }> = []
  for (const c of props.columns) {
    const last = headGroups[headGroups.length - 1]
    if (c.group && last && last.id === c.group.id) last.span++
    else headGroups.push({ id: c.group?.id ?? `solo-${c.key}`, label: c.group?.label ?? null, span: 1, first: c })
  }
  const sizeClass = (c: GridColumn) =>
    c.size === 'xs' ? 'pf-grid__cell--xs' : c.size === 'wide' ? 'pf-grid__cell--wide' : c.size === 'text' || c.kind === 'text' ? 'pf-grid__cell--text' : ''

  const removable = !!props.onRemoveRow && !props.readOnly
  const offset = props.rowHead.editable ? 1 : 0

  return (
    <div className="pf-grid-wrap">
      <table className="pf-grid">
        <thead>
          {hasGroups ? (
            <>
              <tr>
                <th className="pf-grid__corner" rowSpan={2} scope="col">
                  {props.rowHead.header}
                </th>
                {headGroups.map((g) =>
                  g.label ? (
                    <th key={g.id} className="pf-grid__group" colSpan={g.span} scope="colgroup">
                      {g.label}
                    </th>
                  ) : (
                    <th key={g.id} rowSpan={2} scope="col" className={sizeClass(g.first)}>
                      {g.first.header}
                    </th>
                  ),
                )}
                {removable && <th rowSpan={2} className="pf-grid__rowactions" aria-hidden />}
              </tr>
              <tr>
                {props.columns
                  .filter((c) => c.group)
                  .map((c) => (
                    <th key={c.key} scope="col" className={sizeClass(c)}>
                      {c.header}
                    </th>
                  ))}
              </tr>
            </>
          ) : (
            <tr>
              <th className="pf-grid__corner" scope="col">
                {props.rowHead.header}
              </th>
              {props.columns.map((c) => (
                <th key={c.key} scope="col" className={sizeClass(c)}>
                  {c.header}
                </th>
              ))}
              {removable && <th className="pf-grid__rowactions" aria-hidden />}
            </tr>
          )}
        </thead>
        <tbody>
          {rows.map((row) => {
            const headState = props.rowHead.editable ? props.cellState(row, props.rowHead.editable.key) : {}
            return (
              <tr key={row}>
                {props.rowHead.editable ? (
                  <th
                    scope="row"
                    className="pf-grid__rowhead pf-grid__cell"
                    data-invalid={headState.invalid || undefined}
                    data-tip={headState.tip || undefined}
                  >
                    {inputFor(props.rowHead.editable, row, 0, headState, 'pf-grid__input')}
                  </th>
                ) : (
                  <th scope="row" className="pf-grid__rowhead">
                    {props.rowHead.label(row)}
                  </th>
                )}
                {props.columns.map((column, i) => {
                  const state = props.cellState(row, column.key)
                  return (
                    <td
                      key={column.key}
                      className={`pf-grid__cell ${sizeClass(column)}`}
                      data-flag={state.flag || undefined}
                      data-invalid={state.invalid || undefined}
                      data-tip={state.tip || undefined}
                    >
                      {inputFor(column, row, i + offset, state, 'pf-grid__input')}
                    </td>
                  )
                })}
                {removable && (
                  <td className="pf-grid__rowactions">
                    <button
                      type="button"
                      className="pf-btn pf-btn--quiet-danger pf-btn--icon pf-btn--sm"
                      onClick={() => props.onRemoveRow?.(row)}
                      aria-label={`${props.removeLabel ?? ''} ${props.rowName(row)}`}
                    >
                      <Icon.remove aria-hidden />
                    </button>
                  </td>
                )}
              </tr>
            )
          })}
        </tbody>
        {props.footer && (
          <tfoot>
            <tr>
              <th scope="row" className="pf-grid__rowhead">
                {props.footer.label}
              </th>
              {props.columns.map((c) => (
                <td key={c.key}>{props.footer?.values[c.key] ?? ''}</td>
              ))}
              {removable && <td />}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  )
}

export const EntryGrid = memo(EntryGridImpl)

/** "↑↓←→ move between cells · Enter next row · Ctrl V paste a block from Excel" */
export function GridHints(props: { move: ReactNode; enter: ReactNode; paste: ReactNode }) {
  const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
  return (
    <p className="pf-grid-hints pf-no-print">
      <span>
        <kbd className="pf-kbd">↑</kbd>
        <kbd className="pf-kbd">↓</kbd>
        <kbd className="pf-kbd">←</kbd>
        <kbd className="pf-kbd">→</kbd> {props.move}
      </span>
      <span>
        <kbd className="pf-kbd">Enter</kbd> {props.enter}
      </span>
      <span>
        <kbd className="pf-kbd">{mac ? '⌘' : 'Ctrl'}</kbd>
        <kbd className="pf-kbd">V</kbd> {props.paste}
      </span>
    </p>
  )
}

