import { describe, expect, it } from 'vitest'
import { fileNameOf } from './api'

describe('download file names', () => {
  it('reads a plain name', () => {
    expect(fileNameOf('attachment; filename="Rice_Analysis_Unit_1_2026-12-25_DAY.xlsx"')).toBe('Rice_Analysis_Unit_1_2026-12-25_DAY.xlsx')
  })
  it('prefers the UTF-8 name over an encoded one, and never saves the =?UTF-8?Q?…?= form', () => {
    const header = `attachment; filename="=?UTF-8?Q?Rice=5FAnalysis.xlsx?="; filename*=UTF-8''Rice_Analysis.xlsx`
    expect(fileNameOf(header)).toBe('Rice_Analysis.xlsx')
    expect(fileNameOf('attachment; filename="=?UTF-8?Q?Rice=5FAnalysis.xlsx?="')).toBeNull()
  })
  it('has no name without a header', () => {
    expect(fileNameOf(null)).toBeNull()
  })
})
