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
import {
  isMajorServiceType,
  majorServicesAtAGlance,
  serviceTimelineEntries,
  type FuelLogReport,
  type ServiceHistoryEntry,
  type ServiceHistoryReport,
} from './vehicle-reports'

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
const CARD_BG: [number, number, number] = [252, 249, 243]
const CHIP_BG: [number, number, number] = [255, 255, 255]
const ON_ACCENT: [number, number, number] = [255, 250, 240]
const PAGE_TOP = 16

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
  doc.setProperties({ title, creator: 'OdoJournal' })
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
  doc.text(bidiText('ODOJOURNAL'), MARGIN, 16)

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
      bidiText(`OdoJournal · ${reportTitle}`),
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

function finalTableY(doc: jsPDF, fallback: number): number {
  return (
    (doc as jsPDF & { lastAutoTable?: { finalY?: number } }).lastAutoTable
      ?.finalY ?? fallback
  )
}

type Chip = { text: string; width: number; major: boolean }

type ServiceCardLayout = {
  chips: Chip[][]
  itemRows: { lines: string[]; cost: string }[]
  noteLines: string[]
  chipsTop: number
  items: {
    separatorY: number
    labelBaseline: number
    startBaseline: number
  } | null
  notes: {
    separatorY: number
    labelBaseline: number
    startBaseline: number
  } | null
  height: number
}

const CHIP_HEIGHT = 5.2
const CHIP_GAP = 1.2
const CHIP_ROW_GAP = 1.2
const CARD_LINE_HEIGHT = 4.0

function measureChipRows(
  doc: jsPDF,
  entry: ServiceHistoryEntry,
  maxWidth: number,
): Chip[][] {
  doc.setFont(FONT_FAMILY, 'bold')
  doc.setFontSize(7.6)
  const rows: Chip[][] = []
  let row: Chip[] = []
  let rowWidth = 0

  entry.services.forEach((label, index) => {
    const text = bidiText(label)
    const width = Math.min(doc.getTextWidth(text) + 4, maxWidth)
    const chip: Chip = {
      text,
      width,
      major: isMajorServiceType(entry.serviceTypes[index] ?? ''),
    }
    if (row.length > 0 && rowWidth + CHIP_GAP + width > maxWidth) {
      rows.push(row)
      row = []
      rowWidth = 0
    }
    row.push(chip)
    rowWidth = row.length === 1 ? width : rowWidth + CHIP_GAP + width
  })

  if (row.length > 0) {
    rows.push(row)
  }
  return rows
}

function measureServiceCard(
  doc: jsPDF,
  entry: ServiceHistoryEntry,
  contentWidth: number,
  options: ReportFormatOptions,
): ServiceCardLayout {
  const chips = measureChipRows(doc, entry, contentWidth)
  doc.setFont(FONT_FAMILY, 'normal')
  doc.setFontSize(8.2)
  const itemRows = entry.items.map((item) => ({
    lines: doc.splitTextToSize(
      bidiText(item.name),
      Math.max(20, contentWidth - 28),
    ),
    cost: bidiText(formatMoney(item.cost, options.symbol)),
  }))
  const noteLines = entry.notes
    ? doc.splitTextToSize(bidiText(entry.notes), contentWidth)
    : []

  const chipsTop = 13.6
  const chipsHeight =
    chips.length > 0
      ? chips.length * CHIP_HEIGHT + (chips.length - 1) * CHIP_ROW_GAP
      : 0
  let cursor = chipsTop + chipsHeight
  let items: ServiceCardLayout['items'] = null
  if (itemRows.length > 0) {
    const separatorY = cursor + 2.2
    const labelBaseline = separatorY + 3.8
    const startBaseline = labelBaseline + 4.2
    let baseline = startBaseline
    itemRows.forEach((row, index) => {
      baseline += (row.lines.length - 1) * CARD_LINE_HEIGHT
      if (index < itemRows.length - 1) {
        baseline += CARD_LINE_HEIGHT + 0.8
      }
    })
    items = { separatorY, labelBaseline, startBaseline }
    cursor = baseline
  }

  let notes: ServiceCardLayout['notes'] = null
  if (noteLines.length > 0) {
    const separatorY = cursor + 2.2
    const labelBaseline = separatorY + 3.8
    const startBaseline = labelBaseline + 4.2
    notes = { separatorY, labelBaseline, startBaseline }
    cursor = startBaseline + (noteLines.length - 1) * CARD_LINE_HEIGHT
  }

  return {
    chips,
    itemRows,
    noteLines,
    chipsTop,
    items,
    notes,
    height: cursor + 4.2,
  }
}

function drawServiceCard(
  doc: jsPDF,
  entry: ServiceHistoryEntry,
  layout: ServiceCardLayout,
  options: ReportFormatOptions,
  top: number,
  pageWidth: number,
): void {
  const contentLeft = MARGIN + 5
  const contentRight = pageWidth - MARGIN - 4.5
  const major = entry.serviceTypes.some(isMajorServiceType)
  const cardWidth = pageWidth - MARGIN * 2

  doc.setFillColor(...CARD_BG)
  doc.setDrawColor(...BORDER)
  doc.setLineWidth(0.25)
  doc.rect(MARGIN, top, cardWidth, layout.height, 'FD')

  doc.setFillColor(...(major ? ACCENT : BORDER))
  doc.rect(MARGIN, top, major ? 2.4 : 1.4, layout.height, 'F')

  doc.setFont(FONT_FAMILY, 'bold')
  doc.setFontSize(10.5)
  doc.setTextColor(...INK)
  doc.text(bidiText(formatDateOnly(entry.performedAt)), contentLeft, top + 7)
  doc.setFontSize(9.8)
  doc.text(
    entry.cost === null ? '—' : bidiText(formatMoney(entry.cost, options.symbol)),
    contentRight,
    top + 7,
    { align: 'right' },
  )

  doc.setFont(FONT_FAMILY, 'normal')
  doc.setFontSize(8.4)
  doc.setTextColor(...MUTED)
  const meta = [formatOdometer(entry.odometerKm, options.units)]
  if (entry.vendor) {
    meta.push(entry.vendor)
  }
  doc.text(bidiText(meta.join(' · ')), contentLeft, top + 11.6)

  let chipY = top + layout.chipsTop
  for (const row of layout.chips) {
    let chipX = contentLeft
    for (const chip of row) {
      if (chip.major) {
        doc.setFillColor(...ACCENT)
        doc.setDrawColor(...ACCENT)
        doc.roundedRect(chipX, chipY, chip.width, CHIP_HEIGHT, 0.9, 0.9, 'F')
        doc.setTextColor(...ON_ACCENT)
      } else {
        doc.setFillColor(...CHIP_BG)
        doc.setDrawColor(...BORDER)
        doc.setLineWidth(0.2)
        doc.roundedRect(chipX, chipY, chip.width, CHIP_HEIGHT, 0.9, 0.9, 'FD')
        doc.setTextColor(...INK)
      }
      doc.setFont(FONT_FAMILY, 'bold')
      doc.setFontSize(7.6)
      doc.text(chip.text, chipX + 2, chipY + 3.6)
      chipX += chip.width + CHIP_GAP
    }
    chipY += CHIP_HEIGHT + CHIP_ROW_GAP
  }

  if (layout.items) {
    const { separatorY, labelBaseline, startBaseline } = layout.items
    doc.setDrawColor(...BORDER)
    doc.setLineWidth(0.2)
    doc.line(contentLeft, top + separatorY, contentRight, top + separatorY)
    doc.setFont(FONT_FAMILY, 'bold')
    doc.setFontSize(6.3)
    doc.setTextColor(...MUTED)
    doc.text(bidiText('LINE ITEMS'), contentLeft, top + labelBaseline)

    let baseline = top + startBaseline
    doc.setFont(FONT_FAMILY, 'normal')
    doc.setFontSize(8.2)
    layout.itemRows.forEach((row, index) => {
      doc.setTextColor(...INK)
      doc.text(row.cost, contentRight, baseline, { align: 'right' })
      row.lines.forEach((line, lineIndex) => {
        if (lineIndex > 0) {
          baseline += CARD_LINE_HEIGHT
        }
        doc.text(line, contentLeft, baseline)
      })
      if (index < layout.itemRows.length - 1) {
        baseline += CARD_LINE_HEIGHT + 0.8
      }
    })
  }

  if (layout.notes) {
    const { separatorY, labelBaseline, startBaseline } = layout.notes
    doc.setDrawColor(...BORDER)
    doc.setLineWidth(0.2)
    doc.line(contentLeft, top + separatorY, contentRight, top + separatorY)
    doc.setFont(FONT_FAMILY, 'bold')
    doc.setFontSize(6.3)
    doc.setTextColor(...MUTED)
    doc.text(bidiText('NOTES'), contentLeft, top + labelBaseline)

    let baseline = top + startBaseline
    doc.setFont(FONT_FAMILY, 'normal')
    doc.setFontSize(8.2)
    doc.setTextColor(...INK)
    layout.noteLines.forEach((line, index) => {
      if (index > 0) {
        baseline += CARD_LINE_HEIGHT
      }
      doc.text(line, contentLeft, baseline)
    })
  }
}

function drawTimelineYear(
  doc: jsPDF,
  year: string,
  count: number,
  top: number,
  pageWidth: number,
): number {
  doc.setFont(FONT_FAMILY, 'bold')
  doc.setFontSize(13)
  doc.setTextColor(...INK)
  doc.text(year, MARGIN, top + 4)
  doc.setFont(FONT_FAMILY, 'normal')
  doc.setFontSize(8)
  doc.setTextColor(...MUTED)
  doc.text(
    bidiText(`${count} ${count === 1 ? 'service' : 'services'}`),
    pageWidth - MARGIN,
    top + 4,
    { align: 'right' },
  )
  doc.setDrawColor(...BORDER)
  doc.setLineWidth(0.4)
  doc.line(MARGIN, top + 7, pageWidth - MARGIN, top + 7)
  return top + 11
}

function drawServiceSectionHeading(
  doc: jsPDF,
  title: string,
  top: number,
  pageWidth: number,
): number {
  doc.setFont(FONT_FAMILY, 'bold')
  doc.setFontSize(8.2)
  doc.setTextColor(...ACCENT)
  doc.text(bidiText(title.toUpperCase()), MARGIN, top)
  doc.setDrawColor(...BORDER)
  doc.setLineWidth(0.25)
  doc.line(MARGIN, top + 2.2, pageWidth - MARGIN, top + 2.2)
  return top + 6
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

  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const pageBottom = pageHeight - FOOTER_SPACE
  const cardContentWidth = pageWidth - MARGIN * 2 - 9.5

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
    let y = summaryBottom + 9
    const majorServices = majorServicesAtAGlance(report)

    y = drawServiceSectionHeading(doc, 'Major services', y, pageWidth)
    if (majorServices.length === 0) {
      doc.setFont(FONT_FAMILY, 'normal')
      doc.setFontSize(9)
      doc.setTextColor(...MUTED)
      doc.text(
        bidiText('No major services recorded in this log.'),
        MARGIN,
        y + 4,
      )
      y += 11
    } else {
      autoTable(doc, {
        ...tableStyle(),
        startY: y,
        styles: {
          ...tableStyle().styles,
          fontSize: 8.2,
          cellPadding: 2.2,
        },
        head: [
          [
            bidiText('Service'),
            bidiText('Last done'),
            bidiText('Odometer'),
            bidiText('Vendor'),
            bidiText('Total'),
          ],
        ],
        body: majorServices.map((item) => [
          bidiText(
            item.count > 1 ? `${item.label} (${item.count}×)` : item.label,
          ),
          bidiText(formatDateOnly(item.lastPerformedAt)),
          bidiText(formatOdometer(item.odometerKm, options.units)),
          item.vendor ? bidiText(item.vendor) : '—',
          item.cost === null
            ? '—'
            : bidiText(formatMoney(item.cost, options.symbol)),
        ]),
        columnStyles: {
          0: { cellWidth: 48 },
          1: { cellWidth: 30 },
          2: { cellWidth: 28 },
          3: { cellWidth: 42 },
          4: { cellWidth: 38 },
        },
      })
      y = finalTableY(doc, y) + 10
    }

    if (y + 28 > pageBottom) {
      doc.addPage()
      y = PAGE_TOP
    }
    y = drawServiceSectionHeading(doc, 'Service timeline', y, pageWidth) + 3

    let currentYear = ''
    for (const entry of serviceTimelineEntries(report)) {
      const year = entry.performedAt.slice(0, 4)
      const layout = measureServiceCard(
        doc,
        entry,
        cardContentWidth,
        options,
      )
      if (year !== currentYear) {
        if (y + 11 + layout.height > pageBottom) {
          doc.addPage()
          y = PAGE_TOP
        }
        const count = report.entries.filter(
          (item) => item.performedAt.slice(0, 4) === year,
        ).length
        y = drawTimelineYear(doc, year, count, y, pageWidth)
        currentYear = year
      }
      if (y + layout.height > pageBottom) {
        doc.addPage()
        y = PAGE_TOP
        doc.setFont(FONT_FAMILY, 'bold')
        doc.setFontSize(9)
        doc.setTextColor(...MUTED)
        doc.text(bidiText(`${year} continued`), MARGIN, y + 4)
        y += 9
      }
      drawServiceCard(doc, entry, layout, options, y, pageWidth)
      y += layout.height + 4
    }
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
