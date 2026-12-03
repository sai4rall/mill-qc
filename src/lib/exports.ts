// Download helpers shared by the Reports list, the sheet view and the entry pages.
import { api, downloadFromApi } from './api'
import type { DryerReport, Masters, ReportType, RiceReport } from './types'

export const pathOf = (type: ReportType) => (type === 'RICE' ? 'rice-reports' : 'dryer-reports')
export const slugOf = (type: ReportType) => (type === 'RICE' ? 'rice' : 'paraboil')

export function downloadExcel(type: ReportType, id: number, date: string): Promise<void> {
  return downloadFromApi(`/${pathOf(type)}/${id}/export.xlsx`, `${slugOf(type)}-${date}.xlsx`)
}

/** Builds the PDF in the browser; the PDF library is loaded only when a PDF is asked for. */
export async function downloadPdf(type: ReportType, id: number, masters: Masters): Promise<void> {
  const pdf = await import('./pdf')
  if (type === 'RICE') await pdf.exportRicePdf(await api.get<RiceReport>(`/rice-reports/${id}`), masters)
  else await pdf.exportDryerPdf(await api.get<DryerReport>(`/dryer-reports/${id}`), masters)
}
