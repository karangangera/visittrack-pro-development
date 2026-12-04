import ExcelJS from 'exceljs'

export interface ExcelSheetInput {
  name: string
  columns: { header: string; key: string; width?: number; numFmt?: string }[]
  rows: Record<string, unknown>[]
}

export interface ExcelBranding {
  companyName?: string | null
  subtitle?: string | null
}

function sanitizeSheetName(raw: string, used: Set<string>): string {
  const cleaned = (raw || 'Sheet')
    .replace(/[\\/?*\[\]:]/g, ' ')
    .trim()
    .slice(0, 28) || 'Sheet'
  let candidate = cleaned
  let i = 2
  while (used.has(candidate.toLowerCase())) {
    const suffix = ` ${i}`
    candidate = cleaned.slice(0, 31 - suffix.length) + suffix
    i += 1
  }
  used.add(candidate.toLowerCase())
  return candidate
}

function sanitizeCellValue(value: unknown): ExcelJS.CellValue {
  if (value === null || value === undefined) return ''
  if (value instanceof Date) return value
  if (typeof value === 'number') return Number.isFinite(value) ? value : ''
  if (typeof value === 'boolean') return value
  const str = String(value)
  // Prevent spreadsheet formula injection on string cells
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`
  }
  return str
}

export async function buildWorkbookBuffer(
  sheets: ExcelSheetInput[],
  branding?: ExcelBranding,
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook()
  workbook.creator = branding?.companyName || 'TrackzySoft'
  workbook.created = new Date()

  const usedNames = new Set<string>()
  const safeSheets = sheets.length
    ? sheets
    : [{ name: 'Sheet1', columns: [{ header: 'Data', key: 'data', width: 24 }], rows: [] }]

  for (const sheetInput of safeSheets) {
    const sheetName = sanitizeSheetName(sheetInput.name, usedNames)
    const sheet = workbook.addWorksheet(sheetName, {
      views: [{ state: 'frozen', ySplit: branding?.companyName ? 3 : 1 }],
    })

    let headerRowIndex = 1
    if (branding?.companyName) {
      sheet.mergeCells(1, 1, 1, Math.max(1, sheetInput.columns.length))
      const titleCell = sheet.getCell(1, 1)
      titleCell.value = branding.subtitle
        ? `${branding.companyName} — ${branding.subtitle}`
        : branding.companyName
      titleCell.font = { bold: true, size: 13, color: { argb: 'FF0B4F4A' } }
      titleCell.alignment = { vertical: 'middle', horizontal: 'left' }
      sheet.getRow(1).height = 24
      sheet.addRow([])
      headerRowIndex = 3
    }

    const headerRow = sheet.getRow(headerRowIndex)
    sheetInput.columns.forEach((col, index) => {
      const cell = headerRow.getCell(index + 1)
      cell.value = col.header
      cell.font = { bold: true, size: 11, color: { argb: 'FFFFFFFF' } }
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF0B4F4A' },
      }
      cell.alignment = { vertical: 'middle', horizontal: 'left' }
      cell.border = {
        bottom: { style: 'thin', color: { argb: 'FF083A36' } },
      }
    })
    headerRow.height = 22

    const widths = sheetInput.columns.map((col) => Math.max(col.width ?? 12, col.header.length + 4))

    for (const rowObj of sheetInput.rows) {
      const rowValues = sheetInput.columns.map((col, idx) => {
        const val = sanitizeCellValue(rowObj[col.key])
        const len = val instanceof Date ? 19 : String(val).length
        widths[idx] = Math.min(48, Math.max(widths[idx], len + 3))
        return val
      })
      const added = sheet.addRow(rowValues)
      sheetInput.columns.forEach((col, idx) => {
        if (col.numFmt && typeof rowValues[idx] === 'number') {
          added.getCell(idx + 1).numFmt = col.numFmt
        } else if (rowValues[idx] instanceof Date) {
          added.getCell(idx + 1).numFmt = col.numFmt || 'yyyy-mm-dd hh:mm:ss'
        }
      })
    }

    sheetInput.columns.forEach((col, idx) => {
      sheet.getColumn(idx + 1).width = widths[idx]
    })
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer()
  return Buffer.from(arrayBuffer)
}
