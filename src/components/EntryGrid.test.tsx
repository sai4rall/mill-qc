import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { nextBatchNo, newRow } from '../pages/ParaboilEntryPage'
import { EntryGrid, type CellChange, type GridColumn } from './EntryGrid'

const columns: GridColumn[] = [
  { key: 'a', header: 'A', name: 'A', kind: 'number' },
  { key: 'b', header: 'B', name: 'B', kind: 'number' },
]

function Harness({ onChange, rows = 2, onAddRow }: { onChange?: (c: CellChange[]) => void; rows?: number; onAddRow?: () => void }) {
  const [values, setValues] = useState<Record<string, string>>({ '0|a': '9.5' })
  return (
    <EntryGrid
      id="t"
      columns={columns}
      rowCount={rows}
      rowHead={{ header: 'Row', label: (r) => String(r + 1) }}
      getValue={(r, k) => values[`${r}|${k}`] ?? ''}
      cellState={(r, k) => (Number(values[`${r}|${k}`]) > 9 ? { flag: 'high', tip: 'Above limit' } : {})}
      onChange={(changes) => {
        onChange?.(changes)
        setValues((v) => {
          const next = { ...v }
          for (const c of changes) next[`${c.row}|${c.key}`] = c.value
          return next
        })
      }}
      rowName={(r) => `row ${r + 1}`}
      onAddRow={onAddRow}
    />
  )
}

const cell = (row: number, col: number) => document.getElementById(`t-r${row}-c${col}`) as HTMLInputElement

describe('EntryGrid', () => {
  it('marks out-of-limit cells and names them for screen readers', () => {
    render(<Harness />)
    expect(cell(0, 0).closest('td')).toHaveAttribute('data-flag', 'high')
    expect(screen.getByLabelText('row 1 A, Above limit')).toBe(cell(0, 0))
    expect(cell(0, 1).closest('td')).not.toHaveAttribute('data-flag')
  })

  it('moves between cells with arrow keys and Enter, like a spreadsheet', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(cell(0, 0))
    await user.keyboard('{ArrowRight}')
    expect(cell(0, 1)).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(cell(1, 1)).toHaveFocus()
    await user.keyboard('{ArrowLeft}')
    expect(cell(1, 0)).toHaveFocus()
    await user.keyboard('{Shift>}{Enter}{/Shift}')
    expect(cell(0, 0)).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(cell(1, 0)).toHaveFocus()
  })

  it('adds a row when Enter is pressed on the last row (paraboil)', async () => {
    const user = userEvent.setup()
    const onAddRow = vi.fn()
    render(<Harness rows={1} onAddRow={onAddRow} />)
    await user.click(cell(0, 1))
    await user.keyboard('{Enter}')
    expect(onAddRow).toHaveBeenCalledOnce()
  })

  it('pastes a block copied from Excel across cells', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    fireEvent.paste(cell(0, 0), { clipboardData: { getData: () => '1.1\t2.2\n3.3\t4.4\n' } })
    expect(onChange).toHaveBeenCalledWith([
      { row: 0, key: 'a', value: '1.1' },
      { row: 0, key: 'b', value: '2.2' },
      { row: 1, key: 'a', value: '3.3' },
      { row: 1, key: 'b', value: '4.4' },
    ])
    expect(cell(1, 1)).toHaveValue('4.4')
  })
})

describe('paraboil rows', () => {
  it('takes the next batch number, keeping prefixes and zero padding', () => {
    expect(nextBatchNo('B-12')).toBe('B-13')
    expect(nextBatchNo('0098')).toBe('0099')
    expect(nextBatchNo('7')).toBe('8')
    expect(nextBatchNo('')).toBe('')
    expect(nextBatchNo('PB')).toBe('')
  })
  it('copies variety, operator and QC supervisor from the row above', () => {
    const prev = { ...newRow({ defaultVariety: '1010' }), variety: 'SWARNA', operator: 'K. Ravi', qcSupervisor: 'M.PRASAD', batchNo: '41', time: '03:00', remarks: 'ok' }
    const row = newRow({ defaultVariety: '1010' }, prev)
    expect(row).toMatchObject({ variety: 'SWARNA', operator: 'K. Ravi', qcSupervisor: 'M.PRASAD', batchNo: '42', time: '', remarks: '' })
    expect(newRow({ defaultVariety: '1010' }).variety).toBe('1010')
  })
})
