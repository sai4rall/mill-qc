// PDF copies of the two reports, laid out like the paper sheets (A4 landscape, logo header, dark red
// out-of-limit cells, average rows, signature lines). The PDF is always in English, like the sheets.
import { jsPDF } from 'jspdf'
import { autoTable, type CellHookData, type RowInput } from 'jspdf-autotable'
import i18n from '../i18n'
import { formatDateTime, formatTime } from './dates'
import { DRYER_LAYOUT, RICE_GROUPS, dryerLabel, hasSourceRow, readingSource, riceGroupLabel, riceShortLabel, shownSourceParams } from './masters'
import { average, fmt, limitBook } from './quality'
import type { DryerReport, Masters, RiceReading, RiceReport } from './types'

const t = i18n.getFixedT('en')
const INK: [number, number, number] = [24, 38, 28]
const LINE: [number, number, number] = [120, 120, 120]
const HEAD: [number, number, number] = [236, 233, 222]
const GROUP: [number, number, number] = [221, 238, 224]
const AVG: [number, number, number] = [226, 243, 229]
const FLAG: [number, number, number] = [159, 59, 46]
/** Sample not mixed (amber, the warn tokens): never confused with out-of-limit red. */
const NOT_MIXED: [number, number, number] = [251, 240, 207]
const NOT_MIXED_INK: [number, number, number] = [107, 74, 0]
/** The "Source" row under a reading: small grey text on a faint fill, so the readings stay the main thing. */
const SOURCE_ROW: [number, number, number] = [250, 249, 245]
const MUTED: [number, number, number] = [96, 104, 98]

let logoData: Promise<string | null> | null = null
function logo(): Promise<string | null> {
  logoData ??= fetch('/logo.png')
    .then((r) => (r.ok ? r.blob() : Promise.reject(new Error('logo'))))
    .then(
      (blob) =>
        new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => resolve(String(reader.result))
          reader.onerror = () => reject(reader.error)
          reader.readAsDataURL(blob)
        }),
    )
    .catch(() => null)
  return logoData
}

function finalY(doc: jsPDF): number {
  return (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 40
}

function longDate(iso: string): string {
  return new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(`${iso}T00:00:00`))
}

async function header(doc: jsPDF, title: string, meta: Array<[string, string]>) {
  const width = doc.internal.pageSize.getWidth()
  const img = await logo()
  if (img) doc.addImage(img, 'PNG', 10, 7, 18, 18)
  doc.setTextColor(...INK)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(15)
  doc.text(t('app.companyFull').toUpperCase(), 32, 14)
  doc.setFontSize(9.5)
  doc.setFont('helvetica', 'normal')
  doc.text(title.toUpperCase(), 32, 20.5)
  doc.setFontSize(9)
  meta.forEach(([label, value], i) => {
    const y = 11 + i * 5
    doc.setFont('helvetica', 'normal')
    doc.text(label, width - 52, y)
    doc.setFont('helvetica', 'bold')
    doc.text(value, width - 10, y, { align: 'right' })
  })
  doc.setDrawColor(...INK)
  doc.setLineWidth(0.6)
  doc.line(10, 28, width - 10, 28)
}

function sectionTitle(doc: jsPDF, y: number, text: string): number {
  if (y > doc.internal.pageSize.getHeight() - 40) {
    doc.addPage()
    y = 14
  }
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10.5)
  doc.setTextColor(...INK)
  doc.text(text, 10, y)
  return y + 2
}

function footer(doc: jsPDF, audit: { createdBy: string | null; submittedBy: string | null; submittedAt: string | null }) {
  const width = doc.internal.pageSize.getWidth()
  const height = doc.internal.pageSize.getHeight()
  let y = finalY(doc) + 16
  if (y > height - 24) {
    doc.addPage()
    y = 30
  }
  doc.setDrawColor(...LINE)
  doc.setLineWidth(0.3)
  doc.setFontSize(9)
  doc.setFont('helvetica', 'normal')
  const cols = [
    [t('sheet.recordedBy'), audit.createdBy ?? ''],
    [t('sheet.submittedBy'), audit.submittedBy ? `${audit.submittedBy} · ${formatDateTime(audit.submittedAt, 'en')}` : t('sheet.notSubmitted')],
    [t('sheet.signQc'), ''],
    [t('sheet.signManager'), ''],
  ]
  const colW = (width - 20) / cols.length
  cols.forEach(([label, value], i) => {
    const x = 10 + i * colW
    doc.line(x, y, x + colW - 8, y)
    doc.setTextColor(90, 90, 90)
    doc.text(label, x, y + 4.5)
    doc.setTextColor(...INK)
    if (value) doc.text(value, x, y - 1.5)
  })
  const pages = doc.getNumberOfPages()
  const stamp = t('sheet.generatedOn', { time: formatDateTime(new Date().toISOString(), 'en') })
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p)
    doc.setFontSize(7.5)
    doc.setTextColor(120, 120, 120)
    doc.text(`${t('app.companyFull')} · ${t('app.productLong')} · ${stamp}`, 10, height - 6)
    doc.text(t('sheet.page', { page: p, pages }), width - 10, height - 6, { align: 'right' })
  }
}

const baseTable = {
  theme: 'grid' as const,
  margin: { left: 10, right: 10 },
  styles: { font: 'helvetica', fontSize: 7.5, cellPadding: 1.2, halign: 'center' as const, valign: 'middle' as const, lineColor: LINE, lineWidth: 0.15, textColor: INK },
  headStyles: { fillColor: HEAD, textColor: INK, fontStyle: 'bold' as const, fontSize: 6.8 },
  footStyles: { fillColor: AVG, textColor: INK, fontStyle: 'bold' as const },
}

const dash = (v: number | null | undefined) => (v === null || v === undefined ? '-' : fmt(v))

export async function exportRicePdf(report: RiceReport, masters: Masters): Promise<void> {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  const shift = t(`shift.${report.shift}`)
  await header(doc, t('reportType.RICE_sheet', { unit: report.unitName, shift }), [
    [t('sheet.date'), longDate(report.reportDate)],
    [t('sheet.shift'), shift],
    [t('sheet.status'), t(`status.${report.status}`)],
    [t('sheet.flagged'), String(report.outOfLimitCount)],
  ])
  const params = masters.riceParams
  const limits = limitBook(masters.limits, 'RICE')
  const shown = shownSourceParams(masters, params)

  const groupRow: RowInput = [{ content: t('cols.time'), rowSpan: 2 }]
  const subRow: RowInput = []
  for (let i = 0; i < params.length; i++) {
    const p = params[i]
    const g = RICE_GROUPS[p.key]
    if (!g) {
      groupRow.push({ content: riceShortLabel(t, p), rowSpan: 2 })
      continue
    }
    if (i > 0 && RICE_GROUPS[params[i - 1].key] === g) {
      subRow.push(riceShortLabel(t, p))
      continue
    }
    let span = 1
    while (i + span < params.length && RICE_GROUPS[params[i + span].key] === g) span++
    groupRow.push({ content: riceGroupLabel(t, g), colSpan: span, styles: { fillColor: GROUP } })
    subRow.push(riceShortLabel(t, p))
  }

  let y = 36
  const lines = [...report.lines]
  if (lines.length === 0) {
    doc.setFontSize(10)
    doc.text(t('sheet.empty'), 10, y)
  }
  for (const line of lines) {
    const yielding = line.yielding !== null && line.yielding !== undefined ? ` · ${t('sheet.yieldingValue', { value: fmt(line.yielding) })}` : ''
    y = sectionTitle(doc, y, `${line.lineCode ?? ''} · ${line.varietyLabel ?? ''}${yielding}`)
    // Each reading row, then (for readings with a sample source) a "Source" row: "Mixed" or the sources.
    const rows: Array<{ reading: RiceReading; source: boolean }> = []
    for (const r of line.readings) {
      rows.push({ reading: r, source: false })
      if (hasSourceRow(r, shown)) rows.push({ reading: r, source: true })
    }
    const body: RowInput[] = rows.map(({ reading: r, source }) =>
      source
        ? [
            t('sources.row'),
            ...params.map((p) => {
              const src = shown.includes(p) ? readingSource(r, p.key) : null
              return !src ? '' : src === 'mixed' ? t('sources.mixed') : src.join(', ')
            }),
          ]
        : [formatTime(r.time), ...params.map((p) => dash(r.values[p.key]))],
    )
    const avg = params.map((p) => dash(line.averages?.[p.key] ?? average(line.readings.map((r) => r.values[p.key]))))
    autoTable(doc, {
      ...baseTable,
      startY: y,
      head: [groupRow, subRow],
      body,
      foot: [[t('common.average'), ...avg]],
      didParseCell(data: CellHookData) {
        if (data.section !== 'body') return
        const row = rows[data.row.index]
        if (!row) return
        if (row.source) {
          data.cell.styles.fontSize = 6
          data.cell.styles.textColor = MUTED
          data.cell.styles.fillColor = SOURCE_ROW
          if (data.column.index === 0) return
          const p = params[data.column.index - 1]
          const src = shown.includes(p) ? readingSource(row.reading, p.key) : null
          if (src && src !== 'mixed') {
            data.cell.styles.fillColor = NOT_MIXED
            data.cell.styles.textColor = NOT_MIXED_INK
            data.cell.styles.fontStyle = 'bold'
          }
          return
        }
        if (data.column.index === 0) return
        const p = params[data.column.index - 1]
        const reading = row.reading
        const v = reading.values[p.key]
        const range = limits(line.lineId, p.key)
        if (range && v !== null && v !== undefined && ((range.min !== null && v < range.min) || (range.max !== null && v > range.max))) {
          data.cell.styles.fillColor = FLAG
          data.cell.styles.textColor = [255, 255, 255]
          data.cell.styles.fontStyle = 'bold'
        } else if (v !== null && v !== undefined && reading.sources?.[p.key]?.length) {
          data.cell.styles.fillColor = NOT_MIXED
          data.cell.styles.textColor = NOT_MIXED_INK
          data.cell.styles.fontStyle = 'bold'
        }
      },
    })
    y = finalY(doc) + 9
  }
  // Under the last mill: the average over every reading of every rice mill (when there is more than one).
  if (lines.length > 1) {
    const yielding = report.millYielding !== null && report.millYielding !== undefined ? ` · ${t('sheet.yieldingValue', { value: fmt(report.millYielding) })}` : ''
    y = sectionTitle(doc, y, `${t('sheet.allMills')}${yielding}`)
    autoTable(doc, {
      ...baseTable,
      startY: y,
      head: [groupRow, subRow],
      body: [],
      foot: [[t('common.average'), ...params.map((p) => dash(report.millAverages?.[p.key]))]],
    })
    y = finalY(doc) + 9
  }
  footer(doc, report.audit)
  doc.save(`Rice-analysis_${report.unitName.replace(/\s+/g, '-')}_${report.reportDate}_${report.shift}.pdf`)
}

export async function exportDryerPdf(report: DryerReport, masters: Masters): Promise<void> {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  await header(doc, t('reportType.DRYER_sheet', { unit: report.unitName }), [
    [t('sheet.date'), longDate(report.reportDate)],
    [t('sheet.status'), t(`status.${report.status}`)],
    [t('sheet.flagged'), String(report.outOfLimitCount)],
  ])
  const limits = limitBook(masters.limits, 'DRYER')
  const byKey = new Map(masters.dryerParams.map((p) => [p.key, p]))
  let y = 36
  if (report.sections.length === 0) {
    doc.setFontSize(10)
    doc.text(t('sheet.empty'), 10, y)
  }
  for (const section of report.sections) {
    const title = [section.lineCode, section.processLabel].filter(Boolean).join(' · ')
    y = sectionTitle(doc, y, title)
    const headCells = [t('cols.sno'), ...DRYER_LAYOUT.map((c) => (c.kind === 'number' ? dryerLabel(t, c.key, byKey.get(c.key)?.label ?? c.key, section.defectLabel) : t(`cols.${c.key}` as never)))]
    const body = section.rows.map((row) => [
      String(row.serialNo ?? ''),
      ...DRYER_LAYOUT.map((c) => {
        if (c.kind === 'number') return dash(row.values[c.key])
        const v = (row as unknown as Record<string, string | null>)[c.key]
        return c.key === 'time' ? formatTime(v) : (v ?? '')
      }),
    ])
    const foot = [
      t('common.average'),
      ...DRYER_LAYOUT.map((c) => {
        if (c.kind !== 'number' || byKey.get(c.key)?.averaged === false) return ''
        const v = section.averages?.[c.key] ?? average(section.rows.map((r) => r.values[c.key]))
        return v === null || v === undefined ? '' : fmt(v)
      }),
    ]
    autoTable(doc, {
      ...baseTable,
      startY: y,
      styles: { ...baseTable.styles, fontSize: 7 },
      head: [headCells],
      body,
      foot: [foot],
      columnStyles: { 15: { halign: 'left', cellWidth: 30 } },
      didParseCell(data: CellHookData) {
        if (data.section !== 'body' || data.column.index === 0) return
        const col = DRYER_LAYOUT[data.column.index - 1]
        if (!col || col.kind !== 'number') return
        const v = section.rows[data.row.index]?.values[col.key]
        const range = limits(section.lineId, col.key)
        if (range && v !== null && v !== undefined && ((range.min !== null && v < range.min) || (range.max !== null && v > range.max))) {
          data.cell.styles.fillColor = FLAG
          data.cell.styles.textColor = [255, 255, 255]
          data.cell.styles.fontStyle = 'bold'
        }
      },
    })
    y = finalY(doc) + 9
  }
  // Under the last line: the average over every batch of every dryer line (when there is more than one).
  if (report.sections.length > 1) {
    const defects = new Set(report.sections.map((s) => (s.defectLabel ?? '').trim().toLowerCase()))
    const sharedDefect = defects.size === 1 ? report.sections[0].defectLabel : null
    y = sectionTitle(doc, y, t('sheet.allDryers'))
    autoTable(doc, {
      ...baseTable,
      startY: y,
      styles: { ...baseTable.styles, fontSize: 7 },
      head: [[t('cols.sno'), ...DRYER_LAYOUT.map((c) => (c.kind === 'number' ? dryerLabel(t, c.key, byKey.get(c.key)?.label ?? c.key, sharedDefect) : t(`cols.${c.key}` as never)))]],
      body: [],
      foot: [[t('common.average'), ...DRYER_LAYOUT.map((c) => (c.kind !== 'number' || byKey.get(c.key)?.averaged === false ? '' : dash(report.lineAverages?.[c.key])))]],
      columnStyles: { 15: { halign: 'left', cellWidth: 30 } },
    })
    y = finalY(doc) + 9
  }
  footer(doc, report.audit)
  doc.save(`Paraboil-analysis_${report.unitName.replace(/\s+/g, '-')}_${report.reportDate}.pdf`)
}
