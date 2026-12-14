import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { render } from 'bidi-shaper'

import type { Vehicle } from '../api/vehicles'
import type { CurrencySymbol } from '../currency'
import { formatMoney, formatPricePerUnit } from '../currency'
import { formatDate, formatDateOnly, formatDateTime, localDateFromInstant } from '../dates'
import { formatEconomy, type EconomyUnit } from '../economy'
import { downloadBlob } from '../import-export/download'
import {
  convertPricePerLiterToDisplay,
  formatOdometer,
  formatVolume,
  type UnitSystem,
} from '../units'
import type { FuelLogReport, ServiceHistoryReport } from './vehicle-reports'

const FONT_FAMILY = 'IBMPlexSansArabic'
const FONT_REGULAR_FILE = 'IBMPlexSansArabic-Regular.ttf'
const FONT_BOLD_FILE = 'IBMPlexSansArabic-Bold.ttf'
const MARGIN = 12
const FOOTER_SPACE = 18
const SUMMARY_HEIGHT = 18

const INK: [number, number, number] = [18, 16, 12]
const MUTED: [number, number, number] = [82, 75, 65]
const BORDER: [number, number, number] = [160, 147, 125]
const ACCENT: [number, number, number] = [161, 58, 21]
const SURFACE: [number, number, number] = [247, 242, 233]
const ROW_ALT: [number, number, number] = [250, 247, 240]
const ON_ACCENT: [number, number, number] = [255, 250, 240]

export type ReportFormatOptions = {
  units: UnitSystem
  symbol: CurrencySymbol
  economyUnit: EconomyUnit
}

export type GeneratedPdf = {
  blob: Blob
  filename: string
}

type FontData = { regular: string; bold: string }

let fontCache: Promise<FontData> | null = null

function fontUrl(filename: string): string {
  const base = import.meta.env.BASE_URL || '/'
  return `${base}fonts/${filename}`
}

async function fetchFontBase64(url: string): Promise<string> {
  const response = await fetch(url)
  if (!response.ok) {
    throw new Error('Could not load the PDF font. Try exporting again.')
  }
  const bytes = new Uint8Array(await response.arrayBuffer())
  let binary = ''
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i] ?? 0)
  }
  return btoa(binary)
}

function loadFonts(): Promise<FontData> {
  if (!fontCache) {
    fontCache = Promise.all([
      fetchFontBase64(fontUrl(FONT_REGULAR_FILE)),
      fetchFontBase64(fontUrl(FONT_BOLD_FILE)),
    ])
      .then(([regular, bold]) => ({ regular, bold }))
      .catch((error) => {
        fontCache = null
        throw error
      })
  }
  return fontCache
}

function bidiText(value: string): string {
  return render(value, { direction: 'ltr' })
}

function bidiLines(lines: string[]): string {
  return lines.map(bidiText).join('\n')
}

function slugify(value: string): string {
  return value
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
}

function vehicleSlug(vehicle: Pick<Vehicle, 'id' | 'name' | 'make' | 'model'>): string {
  const fromName = slugify(vehicle.name)
  if (fromName) {
    return fromName
  }
  const fromModel = slugify(`${vehicle.make} ${vehicle.model}`)
  return fromModel || `vehicle-${vehicle.id.slice(0, 8)}`
}

function filenameFor(
  vehicle: Pick<Vehicle, 'id' | 'name' | 'make' | 'model'>,
  reportSlug: string,
  generatedAt: string,
): string {
  return `${vehicleSlug(vehicle)}-${reportSlug}-${localDateFromInstant(generatedAt)}.pdf`
}

async function createDocument(
  orientation: 'portrait' | 'landscape',
  title: string,
): Promise<jsPDF> {
  const fonts = await loadFonts()
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' })
  doc.addFileToVFS(FONT_REGULAR_FILE, fonts.regular)
  doc.addFont(FONT_REGULAR_FILE, FONT_FAMILY, 'normal')
  doc.addFileToVFS(FONT_BOLD_FILE, fonts.bold)
  doc.addFont(FONT_BOLD_FILE, FONT_FAMILY, 'bold')
  doc.setFont(FONT_FAMILY, 'normal')
  doc.setProperties({ title, creator: 'Mawter' })
  return doc
}

type SummaryStat = { label: string; value: string }

function drawHeader(
  doc: jsPDF,
  title: string,
  vehicle: FuelLogReport['vehicle'],
  generatedAt: string,
): number {
  const pageWidth = doc.internal.pageSize.getWidth()
  doc.setTextColor(...ACCENT)
  doc.setFont(FONT_FAMILY, 'bold')
  doc.setFontSize(10)
  doc.text(bidiText('MAWTER'), MARGIN, 16)

  doc.setTextColor(...MUTED)
  doc.setFont(FONT_FAMILY, 'normal')
  doc.setFontSize(8)
  doc.text(
    bidiText(`Generated ${formatDate(generatedAt)}`),
    pageWidth - MARGIN,
    16,
    { align: 'right' },
  )

  doc.setTextColor(...INK)
  doc.setFont(FONT_FAMILY, 'bold')
  doc.setFontSize(20)
  doc.text(bidiText(title), MARGIN, 31)

  doc.setTextColor(...MUTED)
  doc.setFont(FONT_FAMILY, 'normal')
  doc.setFontSize(10)
  doc.text(bidiText(vehicle.name), MARGIN, 38)
  doc.setFontSize(9)
  doc.text(bidiText(vehicleIdentityFor(vehicle)), MARGIN, 44)

  doc.setDrawColor(...BORDER)
  doc.setLineWidth(0.4)
  doc.line(MARGIN, 48, pageWidth - MARGIN, 48)
  return 48
}

function drawSummary(
  doc: jsPDF,
  stats: SummaryStat[],
  top: number,
): number {
  const pageWidth = doc.internal.pageSize.getWidth()
  const contentWidth = pageWidth - MARGIN * 2
  const gap = 3
  const boxWidth = (contentWidth - gap * (stats.length - 1)) / stats.length

  stats.forEach((stat, index) => {
    const x = MARGIN + index * (boxWidth + gap)
    doc.setFillColor(...SURFACE)
    doc.setDrawColor(...BORDER)
    doc.setLineWidth(0.25)
    doc.roundedRect(x, top, boxWidth, SUMMARY_HEIGHT, 1, 1, 'FD')

    doc.setTextColor(...MUTED)
    doc.setFont(FONT_FAMILY, 'normal')
    doc.setFontSize(6.5)
    doc.text(bidiText(stat.label.toUpperCase()), x + 3, top + 6)

    doc.setTextColor(...INK)
    doc.setFont(FONT_FAMILY, 'bold')
    doc.setFontSize(9.5)
    doc.text(bidiText(stat.value), x + 3, top + 13.5)
  })

  return top + SUMMARY_HEIGHT
}

function tableStyle() {
  return {
    theme: 'grid' as const,
    styles: {
      font: FONT_FAMILY,
      fontStyle: 'normal' as const,
      fontSize: 8,
      cellPadding: 2.2,
      overflow: 'linebreak' as const,
      textColor: INK,
      lineColor: BORDER,
      lineWidth: 0.2,
      valign: 'top' as const,
    },
    headStyles: {
      fillColor: ACCENT,
      textColor: ON_ACCENT,
      fontStyle: 'bold' as const,
      fontSize: 8,
      lineWidth: 0.2,
    },
    alternateRowStyles: { fillColor: ROW_ALT },
    margin: { top: 16, right: MARGIN, bottom: FOOTER_SPACE, left: MARGIN },
    showHead: 'everyPage' as const,
  }
}

function drawFooters(doc: jsPDF, reportTitle: string): void {
  const pageCount = doc.getNumberOfPages()
  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page)
    doc.setDrawColor(...BORDER)
    doc.setLineWidth(0.25)
    doc.line(MARGIN, pageHeight - 13, pageWidth - MARGIN, pageHeight - 13)
    doc.setTextColor(...MUTED)
    doc.setFont(FONT_FAMILY, 'normal')
    doc.setFontSize(7)
    doc.text(
      bidiText(`Mawter · ${reportTitle}`),
      MARGIN,
      pageHeight - 8,
    )
    doc.text(
      bidiText(`Page ${page} of ${pageCount}`),
      pageWidth - MARGIN,
      pageHeight - 8,
      { align: 'right' },
    )
  }
}

function vehicleIdentityFor(
  vehicle: FuelLogReport['vehicle'],
): string {
  const model = `${vehicle.year} ${vehicle.make} ${vehicle.model}`
  return vehicle.license_plate
    ? `${model} · ${vehicle.license_plate}`
    : model
}

export async function createFuelLogPdf(
  report: FuelLogReport,
  options: ReportFormatOptions,
): Promise<GeneratedPdf> {
  const doc = await createDocument('landscape', 'Fuel log')
  const headerBottom = drawHeader(
    doc,
    'Fuel log',
    report.vehicle,
    report.generatedAt,
  )
  const summaryBottom = drawSummary(
    doc,
    [
      { label: 'Fill-ups', value: String(report.summary.count) },
      {
        label: 'Distance',
        value: formatOdometer(report.summary.totalDistanceKm, options.units),
      },
      {
        label: 'Fuel',
        value: formatVolume(report.summary.totalVolumeL, options.units),
      },
      {
        label: 'Total cost',
        value: formatMoney(report.summary.totalCost, options.symbol),
      },
      {
        label: 'Average economy',
        value: formatEconomy(
          report.summary.averageEconomyKmPerL,
          options.economyUnit,
        ),
      },
    ],
    headerBottom + 6,
  )

  if (report.entries.length === 0) {
    doc.setTextColor(...MUTED)
    doc.setFont(FONT_FAMILY, 'normal')
    doc.setFontSize(10)
    doc.text(
      bidiText('No fill-ups recorded for this vehicle.'),
      MARGIN,
      summaryBottom + 12,
    )
  } else {
    const rows = report.entries.map((entry) => {
      const detailLines = [entry.station, entry.notes].filter(
        (line): line is string => Boolean(line),
      )
      return [
        bidiText(formatDateTime(entry.filledAt)),
        bidiText(formatOdometer(entry.odometerKm, options.units)),
        bidiText(formatVolume(entry.volumeL, options.units)),
        bidiText(
          formatPricePerUnit(
            convertPricePerLiterToDisplay(entry.pricePerLiter, options.units),
            options.symbol,
          ),
        ),
        bidiText(formatMoney(entry.totalCost, options.symbol)),
        bidiText(formatEconomy(entry.economyKmPerL, options.economyUnit)),
        bidiText(entry.isPartial ? 'Partial' : 'Full'),
        detailLines.length > 0 ? bidiLines(detailLines) : '—',
      ]
    })

    autoTable(doc, {
      ...tableStyle(),
      startY: summaryBottom + 6,
      head: [
        [
          bidiText('Date'),
          bidiText('Odometer'),
          bidiText('Fuel'),
          bidiText('Unit price'),
          bidiText('Total'),
          bidiText('Economy'),
          bidiText('Type'),
          bidiText('Station / notes'),
        ],
      ],
      body: rows,
      columnStyles: {
        0: { cellWidth: 30 },
        1: { cellWidth: 26 },
        2: { cellWidth: 28 },
        3: { cellWidth: 28 },
        4: { cellWidth: 26 },
        5: { cellWidth: 28 },
        6: { cellWidth: 20 },
        7: { cellWidth: 87 },
      },
    })
  }

  drawFooters(doc, 'Fuel log')
  return {
    blob: doc.output('blob'),
    filename: filenameFor(report.vehicle, 'fuel-log', report.generatedAt),
  }
}

export async function createServiceHistoryPdf(
  report: ServiceHistoryReport,
  options: ReportFormatOptions,
): Promise<GeneratedPdf> {
  const doc = await createDocument('portrait', 'Service history')
  const headerBottom = drawHeader(
    doc,
    'Service history',
    report.vehicle,
    report.generatedAt,
  )
  const summaryBottom = drawSummary(
    doc,
    [
      { label: 'Records', value: String(report.summary.count) },
      {
        label: 'Total spend',
        value: formatMoney(report.summary.totalSpend, options.symbol),
      },
      {
        label: 'Latest odometer',
        value:
          report.summary.latestOdometerKm === null
            ? '—'
            : formatOdometer(report.summary.latestOdometerKm, options.units),
      },
      {
        label: 'Latest service',
        value: report.summary.lastServiceDate
          ? formatDateOnly(report.summary.lastServiceDate)
          : '—',
      },
    ],
    headerBottom + 6,
  )

  if (report.entries.length === 0) {
    doc.setTextColor(...MUTED)
    doc.setFont(FONT_FAMILY, 'normal')
    doc.setFontSize(10)
    doc.text(
      bidiText('No service history recorded for this vehicle.'),
      MARGIN,
      summaryBottom + 12,
    )
  } else {
    const rows = report.entries.map((entry) => {
      const detailLines: string[] = []
      for (const item of entry.items) {
        detailLines.push(
          `${item.name} — ${formatMoney(item.cost, options.symbol)}`,
        )
      }
      if (entry.notes) {
        if (detailLines.length > 0) {
          detailLines.push('')
        }
        detailLines.push(`Notes: ${entry.notes}`)
      }

      return [
        bidiText(formatDateOnly(entry.performedAt)),
        bidiText(formatOdometer(entry.odometerKm, options.units)),
        entry.services.length > 0
          ? bidiLines(entry.services.map((service) => `• ${service}`))
          : '—',
        entry.vendor ? bidiText(entry.vendor) : '—',
        entry.cost === null
          ? '—'
          : bidiText(formatMoney(entry.cost, options.symbol)),
        detailLines.length > 0 ? bidiLines(detailLines) : '—',
      ]
    })

    autoTable(doc, {
      ...tableStyle(),
      startY: summaryBottom + 6,
      head: [
        [
          bidiText('Date'),
          bidiText('Odometer'),
          bidiText('Service'),
          bidiText('Vendor'),
          bidiText('Total'),
          bidiText('Items & notes'),
        ],
      ],
      body: rows,
      columnStyles: {
        0: { cellWidth: 23 },
        1: { cellWidth: 22 },
        2: { cellWidth: 38 },
        3: { cellWidth: 26 },
        4: { cellWidth: 20 },
        5: { cellWidth: 57 },
      },
    })
  }

  drawFooters(doc, 'Service history')
  return {
    blob: doc.output('blob'),
    filename: filenameFor(
      report.vehicle,
      'service-history',
      report.generatedAt,
    ),
  }
}

export async function downloadFuelLogPdf(
  report: FuelLogReport,
  options: ReportFormatOptions,
): Promise<void> {
  const { blob, filename } = await createFuelLogPdf(report, options)
  downloadBlob(blob, filename)
}

export async function downloadServiceHistoryPdf(
  report: ServiceHistoryReport,
  options: ReportFormatOptions,
): Promise<void> {
  const { blob, filename } = await createServiceHistoryPdf(report, options)
  downloadBlob(blob, filename)
}
