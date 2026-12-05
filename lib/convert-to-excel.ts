import path from 'node:path'
import os from 'node:os'
import { pathToFileURL } from 'node:url'
import ExcelJS from 'exceljs'
import JSZip from 'jszip'
import * as XLSX from 'xlsx'
import { buildWorkbookBuffer, ExcelBranding } from '@/lib/excel'

export type DetectedFileType = 'IMAGE' | 'PDF' | 'CSV' | 'DOCX' | 'DOC' | 'XLSX' | 'XLS' | 'TXT'

export type ExtractedSheet = {
  name: string
  headers: string[]
  rows: (string | number | boolean | Date | null)[][]
}

export type ExtractionResult = {
  fileType: DetectedFileType
  sheets: ExtractedSheet[]
}

const NUMERIC_VALUE_RE = /^[-+]?(?:\$|₹|Rs\.?\s*)?(?:\d{1,3}(?:,\d{3})+|\d+)?\.\d+$|^[-+]?(?:\$|₹|Rs\.?\s*)?(?:\d{1,3}(?:,\d{3})+|\d+)$/i

function isNumericLike(raw: string): boolean {
  const s = raw.trim()
  if (!s) return false
  if (s.includes('/') || s.includes(':')) return false
  return NUMERIC_VALUE_RE.test(s)
}

export function parseTypedCell(raw: unknown): string | number | boolean | Date | null {
  if (raw === null || raw === undefined) return ''
  if (raw instanceof Date) return raw
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : ''
  if (typeof raw === 'boolean') return raw

  const s = String(raw).trim()
  if (!s) return ''

  // Currency/numeric check: supports "$1,876.02", "-$12.00", "₹299", ".26", "65.73"
  // Avoids phone numbers or zero-padded integer IDs (e.g. "03087", "0012")
  const normalizedCurr = s
    .replace(/^(Rs\.?|INR|USD|\$|₹)\s*/i, '')
    .replace(/^([-+])\s*(Rs\.?|INR|USD|\$|₹)\s*/i, '$1')
    .trim()

  if (/^-?(?:\d{1,3}(?:,\d{3})+|\d+)?\.\d+$|^-?(?:\d{1,3}(?:,\d{3})+|\d+)$/.test(normalizedCurr)) {
    const bare = normalizedCurr.replace(/,/g, '')
    const unsigned = bare.replace(/^-/, '')
    if (!/^0\d+$/.test(unsigned)) {
      const n = Number(bare)
      if (Number.isFinite(n)) return n
    }
  }

  // ISO date YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const d = new Date(`${s}T00:00:00Z`)
    if (!Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s) return d
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = s.match(/^(\d{2})[\/\-](\d{2})[\/\-](\d{4})$/)
  if (dmy) {
    const day = Number(dmy[1])
    const month = Number(dmy[2])
    const year = Number(dmy[3])
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const d = new Date(Date.UTC(year, month - 1, day))
      if (d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day) {
        return d
      }
    }
  }

  return s
}

function isImageMagicBytes(buffer: Buffer): boolean {
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return true
  }
  // JPEG: FF D8 FF
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return true
  }
  // WEBP: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return true
  }
  // BMP: BM
  if (buffer.length >= 2 && buffer[0] === 0x42 && buffer[1] === 0x4d) {
    return true
  }
  // TIFF: II*\0 or MM\0*
  if (
    buffer.length >= 4 &&
    ((buffer[0] === 0x49 && buffer[1] === 0x49 && buffer[2] === 0x2a && buffer[3] === 0x00) ||
      (buffer[0] === 0x4d && buffer[1] === 0x4d && buffer[2] === 0x00 && buffer[3] === 0x2a))
  ) {
    return true
  }
  // AVIF / HEIF ISO BMFF: ....ftyp(avif|avis|heic|heix|mif1)
  if (
    buffer.length >= 12 &&
    buffer.subarray(4, 8).toString('ascii') === 'ftyp' &&
    ['avif', 'avis', 'heic', 'heix', 'mif1'].includes(buffer.subarray(8, 12).toString('ascii'))
  ) {
    return true
  }
  return false
}

export async function detectFileTypeByContent(buffer: Buffer, filename: string): Promise<DetectedFileType> {
  if (!buffer || buffer.length === 0) {
    throw new Error('The uploaded file is empty.')
  }

  const ext = path.extname(filename || '').toLowerCase()

  if (isImageMagicBytes(buffer)) {
    return 'IMAGE'
  }

  // PDF: %PDF-
  if (buffer.subarray(0, 1024).toString('latin1').includes('%PDF-')) {
    return 'PDF'
  }

  // Reject Windows PE executables / ELF / unknown binary executables explicitly
  if (buffer.length >= 2 && buffer[0] === 0x4d && buffer[1] === 0x5a) {
    throw new Error('Unsupported or unsafe executable file type.')
  }
  if (buffer.length >= 4 && buffer[0] === 0x7f && buffer[1] === 0x45 && buffer[2] === 0x4c && buffer[3] === 0x46) {
    throw new Error('Unsupported binary executable file type.')
  }

  // ZIP-based Office OpenXML (DOCX / XLSX)
  if (buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04) {
    let zip: JSZip
    try {
      zip = await JSZip.loadAsync(buffer)
    } catch {
      throw new Error('The uploaded Office file appears corrupt or unreadable.')
    }
    if (zip.file('word/document.xml')) return 'DOCX'
    if (zip.file('xl/workbook.xml')) return 'XLSX'
    throw new Error('Unsupported ZIP archive. Only DOCX and XLSX documents are allowed.')
  }

  // OLE2 Compound Binary (legacy DOC / XLS)
  if (
    buffer.length >= 8 &&
    buffer[0] === 0xd0 &&
    buffer[1] === 0xcf &&
    buffer[2] === 0x11 &&
    buffer[3] === 0xe0 &&
    buffer[4] === 0xa1 &&
    buffer[5] === 0xb1 &&
    buffer[6] === 0x1a &&
    buffer[7] === 0xe1
  ) {
    if (ext === '.xls') return 'XLS'
    if (ext === '.doc') return 'DOC'
    const latin = buffer.toString('latin1')
    if (latin.includes('Workbook') || latin.includes('Book')) return 'XLS'
    if (latin.includes('WordDocument')) return 'DOC'
    throw new Error('Unrecognized legacy Office file.')
  }

  // Check if valid UTF-8 / text content (no NUL bytes, mostly printable)
  const sample = buffer.subarray(0, Math.min(buffer.length, 8192))
  if (sample.includes(0x00)) {
    throw new Error('Unsupported binary file type. Upload JPG, PNG, WEBP, BMP, TIFF, AVIF, PDF, CSV, DOC/DOCX, XLSX/XLS, or TXT.')
  }
  let controlCount = 0
  for (let i = 0; i < sample.length; i += 1) {
    const b = sample[i]
    if (b < 32 && b !== 9 && b !== 10 && b !== 13) controlCount += 1
  }
  if (controlCount / sample.length > 0.03) {
    throw new Error('File contains unreadable binary bytes and cannot be converted.')
  }

  const textStart = sample.toString('utf8').trimStart()
  if (textStart.startsWith('{\\rtf')) return 'DOC'
  if (ext === '.csv' || ext === '.tsv') return 'CSV'
  if (ext === '.txt' || ext === '.log') return 'TXT'

  const lines = textStart.split(/\r?\n/).filter((l) => l.trim().length > 0).slice(0, 5)
  if (lines.length >= 1 && (lines[0].includes(',') || lines[0].includes('\t') || lines[0].includes(';'))) {
    return 'CSV'
  }
  if (
    ['.pdf', '.jpg', '.jpeg', '.png', '.webp', '.bmp', '.tif', '.tiff', '.avif', '.docx', '.xlsx', '.xls'].includes(ext)
  ) {
    throw new Error(`File contents do not match ${ext.toUpperCase()} format or the file is corrupt.`)
  }
  return 'TXT'
}

function normalizeGridToSheet(name: string, rawGrid: unknown[][]): ExtractedSheet | null {
  const nonEmptyRows = rawGrid
    .map((row) => (Array.isArray(row) ? row : [row]))
    .filter((row) => row.some((cell) => String(cell ?? '').trim() !== ''))

  if (nonEmptyRows.length === 0) return null

  const maxCols = Math.max(1, ...nonEmptyRows.map((r) => r.length))
  const firstRow = nonEmptyRows[0]
  const headers = Array.from({ length: maxCols }, (_, idx) => {
    const h = String(firstRow[idx] ?? '').trim()
    return h || `Column ${idx + 1}`
  })

  const dataRows = nonEmptyRows.slice(1).map((row) =>
    Array.from({ length: maxCols }, (_, idx) => parseTypedCell(row[idx] ?? '')),
  )

  return {
    name: name.slice(0, 31) || 'Sheet1',
    headers,
    rows: dataRows,
  }
}

export function parseDelimitedText(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '')
  const sampleLines = clean.split(/\r?\n/).filter((l) => l.trim().length > 0).slice(0, 10)
  if (sampleLines.length === 0) return []

  const candidates = [',', ';', '\t', '|']
  let bestDelim = ','
  let bestScore = -1
  for (const delim of candidates) {
    const counts = sampleLines.map((l) => l.split(delim).length - 1)
    const total = counts.reduce((a, b) => a + b, 0)
    if (total > bestScore) {
      bestScore = total
      bestDelim = delim
    }
  }
  if (bestScore <= 0) {
    const spaceGrid = clean
      .split(/\r?\n/)
      .filter((l) => l.trim().length > 0)
      .map((l) => l.trim().split(/\s{2,}/))
    if (spaceGrid.some((r) => r.length > 1)) return spaceGrid
    return clean
      .split(/\r?\n/)
      .filter((l) => l.trim().length > 0)
      .map((l) => [l.trim()])
  }

  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i]
    const next = clean[i + 1]
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"'
        i += 1
      } else if (ch === '"') {
        inQuotes = false
      } else {
        field += ch
      }
    } else if (ch === '"' && field.trim() === '') {
      inQuotes = true
      field = ''
    } else if (ch === bestDelim) {
      row.push(field.trim())
      field = ''
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim())
      rows.push(row)
      row = []
      field = ''
      i += 1
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim())
      rows.push(row)
      row = []
      field = ''
    } else {
      field += ch
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim())
    rows.push(row)
  }

  return rows.filter((r) => r.some((cell) => cell.trim() !== ''))
}

function extractCsvOrTxt(buffer: Buffer, fileType: 'CSV' | 'TXT'): ExtractedSheet[] {
  const text = buffer.toString('utf8')
  const grid = parseDelimitedText(text)
  const sheet = normalizeGridToSheet(fileType === 'CSV' ? 'CSV Data' : 'Text Data', grid)
  if (!sheet) throw new Error('No tabular or readable text data was found in the file.')
  return [sheet]
}

async function extractXlsxOrXls(buffer: Buffer, fileType: 'XLSX' | 'XLS'): Promise<ExtractedSheet[]> {
  if (fileType === 'XLSX') {
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(buffer as unknown as ArrayBuffer)
    const sheets: ExtractedSheet[] = []
    wb.eachSheet((ws) => {
      const grid: unknown[][] = []
      ws.eachRow({ includeEmpty: false }, (row) => {
        const vals = Array.isArray(row.values) ? row.values.slice(1) : []
        grid.push(
          vals.map((cell) => {
            if (cell && typeof cell === 'object' && 'result' in cell) return (cell as { result: unknown }).result
            if (cell && typeof cell === 'object' && 'text' in cell) return (cell as { text: unknown }).text
            return cell
          }),
        )
      })
      const sheet = normalizeGridToSheet(ws.name, grid)
      if (sheet) sheets.push(sheet)
    })
    if (sheets.length > 0) return sheets
  }

  const wb = XLSX.read(buffer, { type: 'buffer', cellDates: true })
  const sheets: ExtractedSheet[] = []
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name]
    const grid = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' })
    const sheet = normalizeGridToSheet(name, grid)
    if (sheet) sheets.push(sheet)
  }
  if (sheets.length === 0) throw new Error('The spreadsheet contains no readable data.')
  return sheets
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
}

async function extractDocx(buffer: Buffer): Promise<ExtractedSheet[]> {
  const zip = await JSZip.loadAsync(buffer)
  const docXmlFile = zip.file('word/document.xml')
  if (!docXmlFile) throw new Error('Invalid DOCX document structure.')
  const xml = await docXmlFile.async('string')

  const sheets: ExtractedSheet[] = []
  const tables = xml.match(/<w:tbl[\s\S]*?<\/w:tbl>/g) ?? []

  tables.forEach((tblXml, idx) => {
    const rowMatches = tblXml.match(/<w:tr[\s\S]*?<\/w:tr>/g) ?? []
    const grid: string[][] = []
    for (const trXml of rowMatches) {
      const cellMatches = trXml.match(/<w:tc[\s\S]*?<\/w:tc>/g) ?? []
      const rowCells = cellMatches.map((tcXml) => {
        const textRuns = tcXml.match(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g) ?? []
        return textRuns
          .map((t) => decodeXmlEntities(t.replace(/<[^>]+>/g, '')))
          .join('')
          .trim()
      })
      if (rowCells.some((c) => c !== '')) grid.push(rowCells)
    }
    const sheet = normalizeGridToSheet(`Table ${idx + 1}`, grid)
    if (sheet) sheets.push(sheet)
  })

  if (sheets.length > 0) return sheets

  const mammoth = await import('mammoth')
  const result = await mammoth.extractRawText({ buffer })
  const grid = parseDelimitedText(result.value || '')
  const fallback = normalizeGridToSheet('Document Content', grid)
  if (!fallback) throw new Error('No tables or text found in the DOCX file.')
  return [fallback]
}

function extractLegacyDoc(buffer: Buffer): ExtractedSheet[] {
  const text = buffer.toString('utf8')
  if (text.trimStart().startsWith('{\\rtf')) {
    const stripped = text
      .replace(/\\par[d]?/g, '\n')
      .replace(/\\tab/g, '\t')
      .replace(/\\[a-z]+-?\d*\s?/gi, '')
      .replace(/[{}]/g, '')
    const grid = parseDelimitedText(stripped)
    const sheet = normalizeGridToSheet('DOC Content', grid)
    if (sheet) return [sheet]
  }
  const printable = buffer
    .toString('latin1')
    .replace(/[^\x20-\x7E\r\n\t]/g, ' ')
    .replace(/ {3,}/g, '  ')
  const lines = printable
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 4 && /[A-Za-z0-9]/.test(l))
  const grid = parseDelimitedText(lines.join('\n'))
  const sheet = normalizeGridToSheet('DOC Content', grid)
  if (!sheet) throw new Error('Could not extract readable table data from DOC file.')
  return [sheet]
}

// =====================================================================
// Coordinate-based PDF & OCR table extraction (multi-table + sparse col)
// =====================================================================

export type PositionedItem = { text: string; x: number; y: number; width: number; height: number }
export type CellSpan = { x: number; endX: number; text: string }
export type VisualLine = { y: number; height: number; fullText: string; cells: CellSpan[] }

const HEADER_KEYWORDS = new Set([
  'date',
  'description',
  'particulars',
  'details',
  'debit',
  'credit',
  'balance',
  'amount',
  'total',
  'qty',
  'quantity',
  'price',
  'rate',
  'item',
  'status',
  'check',
  'check #',
  'cheque',
  'invoice',
  'tax',
  'withdrawals',
  'deposits',
  'fee',
  'fees',
  'charges',
  'reference',
  'ref',
])

function canonicalSectionName(heading: string): string | null {
  const clean = heading.replace(/\s+/g, ' ').trim()
  if (/summary\s+of\s+your\s+account|account\s+summary/i.test(clean)) return 'Account Summary'
  if (/account\s+transactions|transaction\s+history|transactions\s+by\s+date/i.test(clean)) return 'Account Transactions'
  if (/deposits(\s+and\s+other\s+credits)?/i.test(clean)) return 'Deposits'
  if (/withdrawals(\s+and\s+other\s+debits)?/i.test(clean)) return 'Withdrawals'
  if (/(account\s+)?service\s+charges(\s+and\s+fees)?/i.test(clean)) return 'Service Charges'
  if (/checks\s+paid/i.test(clean)) return 'Checks Paid'
  return null
}

function isNoiseLine(text: string): boolean {
  const s = text.trim()
  if (!s) return true
  if (/^page\s+\d+\s+of\s+\d+$/i.test(s)) return true
  if (/^\(\*?indicates\s+out\s+of\s+sequence\)$/i.test(s)) return true
  if (/^check\s+images\s+for/i.test(s) || /^check\s+images\s+are\s+not\s+shown/i.test(s)) return true
  if (/^activity\s+for\s+.*continued$/i.test(s) || /^account\s+#\s*\d+$/i.test(s)) return true
  if (/^you\s+have\s+successfully\s+opened\s+a\s+sample\s+statement/i.test(s) || /^please\s+continue\s+with\s+your\s+e-statement/i.test(s)) return true
  return false
}

export function buildVisualLines(items: PositionedItem[]): VisualLine[] {
  // Split single PDF tokens that contain 3+ spaces inside one span (rare but happens in exported PDFs)
  const splitItems: PositionedItem[] = []
  for (const item of items) {
    const raw = item.text
    if (!raw.trim()) continue
    if (/\S\s{3,}\S/.test(raw)) {
      const charW = raw.length > 0 ? Math.max(3, item.width / raw.length) : 5
      let offset = 0
      for (const seg of raw.split(/(\s{3,})/)) {
        if (!seg) continue
        if (seg.trim().length > 0) {
          splitItems.push({
            text: seg,
            x: item.x + offset * charW,
            y: item.y,
            width: Math.max(4, seg.length * charW),
            height: item.height,
          })
        }
        offset += seg.length
      }
    } else {
      splitItems.push(item)
    }
  }

  const clean = splitItems.filter((i) => i.text.trim().length > 0)
  if (clean.length === 0) return []

  const avgHeight = clean.reduce((s, i) => s + (i.height || 11), 0) / clean.length
  const yTol = Math.max(4, avgHeight * 0.55)

  const sortedByY = [...clean].sort((a, b) => a.y - b.y || a.x - b.x)
  const rawLines: PositionedItem[][] = []
  for (const item of sortedByY) {
    const lastLine = rawLines[rawLines.length - 1]
    if (!lastLine || Math.abs(item.y - lastLine[0].y) > yTol) {
      rawLines.push([item])
    } else {
      lastLine.push(item)
    }
  }

  return rawLines.map((line) => {
    const ordered = [...line].sort((a, b) => a.x - b.x)
    const lineHeight = ordered.reduce((s, t) => s + (t.height || avgHeight), 0) / ordered.length
    const gapThreshold = Math.max(7, lineHeight * 0.85)
    const cells: CellSpan[] = []

    for (const token of ordered) {
      const text = token.text.trim()
      if (!text) continue
      const prev = cells[cells.length - 1]
      const tokenEnd = token.x + Math.max(token.width, text.length * 4)
      if (!prev) {
        cells.push({ x: token.x, endX: tokenEnd, text })
      } else if (token.x - prev.endX <= gapThreshold) {
        prev.text = `${prev.text} ${text}`
        prev.endX = Math.max(prev.endX, tokenEnd)
      } else {
        cells.push({ x: token.x, endX: tokenEnd, text })
      }
    }

    const fullText = cells.map((c) => c.text).join(' ').trim()
    return { y: ordered[0].y, height: lineHeight, fullText, cells }
  })
}

function isColumnHeaderLine(line: VisualLine): boolean {
  if (line.cells.length < 2) return false
  let keywordHits = 0
  let numericCells = 0
  for (const c of line.cells) {
    const lower = c.text.toLowerCase().trim()
    if (isNumericLike(c.text)) numericCells += 1
    const words = lower.split(/[^a-z#]+/).filter(Boolean)
    if (HEADER_KEYWORDS.has(lower) || words.some((w) => HEADER_KEYWORDS.has(w))) {
      keywordHits += 1
    }
  }
  if (numericCells > 0) return false
  return keywordHits >= 2
}

type ColumnAnchor = {
  header: string
  minX: number
  maxX: number
  rightX: number
  isNumericCol: boolean
}

function detectRepeatingHeaderGroupSize(headers: string[]): number {
  const n = headers.length
  if (n < 4) return 1
  for (let size = 2; size <= Math.floor(n / 2); size += 1) {
    if (n % size !== 0) continue
    const base = headers.slice(0, size).map((h) => h.toLowerCase().trim())
    let allMatch = true
    for (let offset = size; offset < n; offset += size) {
      for (let j = 0; j < size; j += 1) {
        if (headers[offset + j].toLowerCase().trim() !== base[j]) {
          allMatch = false
          break
        }
      }
      if (!allMatch) break
    }
    if (allMatch) return size
  }
  return 1
}

function isNumericHeaderName(h: string): boolean {
  return /^(debit|credit|balance|amount|total|price|qty|quantity|rate|tax|fee|charges|deposits|withdrawals)$/i.test(
    h.trim(),
  )
}

function alignRowsWithHeader(headerLine: VisualLine, dataLines: VisualLine[]): { headers: string[]; rows: string[][] } {
  const hCells = headerLine.cells
  const anchors: ColumnAnchor[] = hCells.map((c) => ({
    header: c.text.trim(),
    minX: c.x,
    maxX: c.endX,
    rightX: c.endX,
    isNumericCol: isNumericHeaderName(c.text),
  }))

  // Refine numeric column horizontal bounds from aligned numbers across data rows
  // so right-aligned wide numbers (like "1,216.92" under narrower "Credit") still map cleanly
  for (const line of dataLines) {
    for (const cell of line.cells) {
      if (!isNumericLike(cell.text)) continue
      let bestIdx = -1
      let bestRightDist = Infinity
      for (let i = 0; i < anchors.length; i += 1) {
        if (!anchors[i].isNumericCol) continue
        const rightDist = Math.abs(cell.endX - anchors[i].rightX)
        const centerDist = Math.abs((cell.x + cell.endX) / 2 - (anchors[i].minX + anchors[i].maxX) / 2)
        const d = Math.min(rightDist, centerDist)
        if (d < bestRightDist && d <= 48) {
          bestRightDist = d
          bestIdx = i
        }
      }
      if (bestIdx >= 0) {
        anchors[bestIdx].minX = Math.min(anchors[bestIdx].minX, cell.x - 4)
        anchors[bestIdx].maxX = Math.max(anchors[bestIdx].maxX, cell.endX + 4)
      }
    }
  }

  // Compute safe non-overlapping intervals [leftBound, rightBound] per column
  const leftBounds: number[] = Array(anchors.length).fill(0)
  const rightBounds: number[] = Array(anchors.length).fill(Infinity)
  leftBounds[0] = -Infinity

  for (let i = 1; i < anchors.length; i += 1) {
    const prev = anchors[i - 1]
    const curr = anchors[i]
    // If right column is numeric and left column is wide description text, set split just left of numeric column
    const split = curr.isNumericCol && !prev.isNumericCol
      ? Math.max(prev.minX + 20, curr.minX - 10)
      : (prev.maxX + curr.minX) / 2
    rightBounds[i - 1] = split
    leftBounds[i] = split
  }

  const mappedRows: string[][] = []
  for (const line of dataLines) {
    const row = Array(anchors.length).fill('')
    for (const cell of line.cells) {
      const center = (cell.x + cell.endX) / 2
      let colIdx = -1
      if (isNumericLike(cell.text)) {
        // Match right-aligned numbers by right edge / interval inside numeric columns first
        let bestDist = Infinity
        for (let i = 0; i < anchors.length; i += 1) {
          if (center >= leftBounds[i] && center < rightBounds[i]) {
            colIdx = i
            break
          }
          if (anchors[i].isNumericCol) {
            const d = Math.min(Math.abs(cell.endX - anchors[i].rightX), Math.abs(center - (anchors[i].minX + anchors[i].maxX) / 2))
            if (d < bestDist) {
              bestDist = d
              colIdx = i
            }
          }
        }
      } else {
        for (let i = 0; i < anchors.length; i += 1) {
          if (cell.x >= leftBounds[i] && cell.x < rightBounds[i]) {
            colIdx = i
            break
          }
        }
        if (colIdx === -1) {
          colIdx = anchors.length - 1
        }
      }

      if (colIdx < 0) colIdx = 0
      row[colIdx] = row[colIdx] ? `${row[colIdx]} ${cell.text}` : cell.text
    }
    if (row.some((v) => v.trim() !== '')) {
      mappedRows.push(row)
    }
  }

  const rawHeaders = anchors.map((a) => a.header)
  const groupSize = detectRepeatingHeaderGroupSize(rawHeaders)
  if (groupSize > 1 && rawHeaders.length > groupSize) {
    const unifiedHeaders = rawHeaders.slice(0, groupSize)
    const unrolled: string[][] = []
    const numGroups = rawHeaders.length / groupSize
    for (let g = 0; g < numGroups; g += 1) {
      const startCol = g * groupSize
      for (const r of mappedRows) {
        const slice = r.slice(startCol, startCol + groupSize)
        if (slice.some((v) => v.trim() !== '')) {
          unrolled.push(slice)
        }
      }
    }
    return { headers: unifiedHeaders, rows: unrolled }
  }

  return { headers: rawHeaders, rows: mappedRows }
}

function alignRowsWithoutHeader(lines: VisualLine[], sectionName: string): { headers: string[]; rows: string[][] } {
  // Check for 2-column side-by-side summary key/value boxes: [Label1, Val1, Label2, Val2]
  if (sectionName === 'Account Summary' || /summary/i.test(sectionName)) {
    const leftPairs: [string, string][] = []
    const rightPairs: [string, string][] = []
    const singlePairs: [string, string][] = []
    let structuredSummaryRows = 0

    for (const line of lines) {
      const cells = line.cells
      if (cells.length === 4 && !isNumericLike(cells[0].text) && isNumericLike(cells[1].text) && !isNumericLike(cells[2].text) && isNumericLike(cells[3].text)) {
        leftPairs.push([cells[0].text, cells[1].text])
        rightPairs.push([cells[2].text, cells[3].text])
        structuredSummaryRows += 1
      } else if (cells.length === 2 && !isNumericLike(cells[0].text) && isNumericLike(cells[1].text)) {
        if (cells[0].x > 250) rightPairs.push([cells[0].text, cells[1].text])
        else leftPairs.push([cells[0].text, cells[1].text])
        structuredSummaryRows += 1
      } else if (cells.length >= 2) {
        singlePairs.push([cells.slice(0, -1).map((c) => c.text).join(' '), cells[cells.length - 1].text])
      }
    }

    if (structuredSummaryRows >= 2) {
      return {
        headers: ['Metric', 'Value'],
        rows: [...leftPairs, ...rightPairs, ...singlePairs],
      }
    }
  }

  // Fallback general coordinate clustering for headerless tables
  const allXs = lines.flatMap((l) => l.cells.map((c) => c.x)).sort((a, b) => a - b)
  const anchors: number[] = []
  for (const x of allXs) {
    const last = anchors[anchors.length - 1]
    if (last === undefined || x - last > 28) anchors.push(x)
  }
  const grid = lines.map((line) => {
    const row = Array(Math.max(1, anchors.length)).fill('')
    for (const c of line.cells) {
      let best = 0
      let bestDist = Infinity
      anchors.forEach((ax, i) => {
        const d = Math.abs(c.x - ax)
        if (d < bestDist) {
          bestDist = d
          best = i
        }
      })
      row[best] = row[best] ? `${row[best]} ${c.text}` : c.text
    }
    return row
  })
  if (grid.length === 0) return { headers: ['Column 1'], rows: [] }
  return { headers: grid[0], rows: grid.slice(1) }
}

export function extractStructuredTablesFromPage(items: PositionedItem[], pageNum: number): ExtractedSheet[] {
  const visualLines = buildVisualLines(items).filter((l) => !isNoiseLine(l.fullText))
  if (visualLines.length === 0) return []

  const avgLineGap =
    visualLines.length > 1
      ? visualLines.slice(1).reduce((s, l, i) => s + Math.max(0, l.y - visualLines[i].y), 0) / (visualLines.length - 1)
      : 14

  type RawSection = { title: string | null; headerLine: VisualLine | null; lines: VisualLine[] }
  const sections: RawSection[] = []
  let current: RawSection = { title: null, headerLine: null, lines: [] }
  let pendingHeading: string | null = null

  for (let i = 0; i < visualLines.length; i += 1) {
    const line = visualLines[i]
    const prevLine = i > 0 ? visualLines[i - 1] : null
    const dy = prevLine ? line.y - prevLine.y : 0

    const namedSec = canonicalSectionName(line.fullText)
    if (namedSec) {
      if (current.headerLine || current.lines.length > 0) {
        sections.push(current)
      }
      current = { title: namedSec, headerLine: null, lines: [] }
      pendingHeading = namedSec
      continue
    }

    if (isColumnHeaderLine(line)) {
      if (current.headerLine || current.lines.length > 1) {
        sections.push(current)
        current = { title: pendingHeading, headerLine: line, lines: [] }
      } else {
        current = { title: current.title || pendingHeading, headerLine: line, lines: [] }
      }
      pendingHeading = null
      continue
    }

    // Large vertical gap often separates tables / summary boxes
    if (current.headerLine && dy > Math.max(26, avgLineGap * 2.3) && line.cells.length <= 2 && !/^\d{1,2}\/\d{1,2}/.test(line.fullText)) {
      sections.push(current)
      current = { title: null, headerLine: null, lines: [] }
    }

    if (!current.headerLine && line.cells.length === 1 && !isNumericLike(line.fullText) && line.fullText.length <= 60) {
      pendingHeading = line.fullText
    }
    current.lines.push(line)
  }
  if (current.headerLine || current.lines.length > 0) {
    sections.push(current)
  }

  const sheets: ExtractedSheet[] = []
  const namedSections = sections.filter((s) => s.headerLine || s.title === 'Account Summary')

  if (namedSections.length > 0) {
    for (let idx = 0; idx < namedSections.length; idx += 1) {
      const sec = namedSections[idx]
      const sheetName = sec.title || (sections.length === 1 ? `Page ${pageNum}` : `Page ${pageNum} Table ${idx + 1}`)
      const aligned = sec.headerLine
        ? alignRowsWithHeader(sec.headerLine, sec.lines)
        : alignRowsWithoutHeader(sec.lines, sheetName)
      const sheet = normalizeGridToSheet(sheetName, [aligned.headers, ...aligned.rows])
      if (sheet) sheets.push(sheet)
    }
    return sheets
  }

  // Fallback for generic single-table page (invoices, simple lists, scanned multi-page test fixtures)
  const genericAligned = alignRowsWithoutHeader(visualLines, `Page ${pageNum}`)
  const genericSheet = normalizeGridToSheet(`Page ${pageNum}`, [genericAligned.headers, ...genericAligned.rows])
  return genericSheet ? [genericSheet] : []
}

async function normalizeImageToOcrPng(imageBuffer: Buffer): Promise<Buffer> {
  const { createCanvas, loadImage } = await import('@napi-rs/canvas')

  // Decode TIFF explicitly via UTIF
  const isTiff =
    imageBuffer.length >= 4 &&
    ((imageBuffer[0] === 0x49 && imageBuffer[1] === 0x49 && imageBuffer[2] === 0x2a && imageBuffer[3] === 0x00) ||
      (imageBuffer[0] === 0x4d && imageBuffer[1] === 0x4d && imageBuffer[2] === 0x00 && imageBuffer[3] === 0x2a))

  if (isTiff) {
    const utifMod = await import('utif')
    const UTIF = ((utifMod as unknown as { default?: typeof utifMod }).default ?? utifMod) as typeof utifMod
    const ifds = UTIF.decode(imageBuffer)
    if (!ifds || ifds.length === 0) throw new Error('Could not decode TIFF image.')
    UTIF.decodeImage(imageBuffer, ifds[0])
    const rgba = UTIF.toRGBA8(ifds[0])
    const srcW = Math.max(1, ifds[0].width)
    const srcH = Math.max(1, ifds[0].height)
    const rawCanvas = createCanvas(srcW, srcH)
    const rawCtx = rawCanvas.getContext('2d')
    const imgData = rawCtx.createImageData(srcW, srcH)
    imgData.data.set(rgba)
    rawCtx.putImageData(imgData, 0, 0)

    const scale = srcW < 1200 ? Math.min(2.5, 1400 / srcW) : 1
    const outW = Math.round(srcW * scale)
    const outH = Math.round(srcH * scale)
    const outCanvas = createCanvas(outW, outH)
    const outCtx = outCanvas.getContext('2d')
    outCtx.fillStyle = '#FFFFFF'
    outCtx.fillRect(0, 0, outW, outH)
    outCtx.drawImage(rawCanvas, 0, 0, outW, outH)
    return outCanvas.toBuffer('image/png')
  }

  let img
  try {
    img = await loadImage(imageBuffer)
  } catch {
    throw new Error('Could not decode uploaded image. Verify that it is a valid JPG, PNG, WEBP, BMP, TIFF, or AVIF file.')
  }

  const srcW = Math.max(1, img.width)
  const srcH = Math.max(1, img.height)
  const scale = srcW < 1200 ? Math.min(2.5, 1400 / srcW) : srcW > 2800 ? 2800 / srcW : 1
  const outW = Math.round(srcW * scale)
  const outH = Math.round(srcH * scale)

  const canvas = createCanvas(outW, outH)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, outW, outH)
  ctx.drawImage(img, 0, 0, outW, outH)
  return canvas.toBuffer('image/png')
}

export async function ocrImageToItems(imageBuffer: Buffer): Promise<{ items: PositionedItem[]; rawText: string }> {
  const pngBuffer = await normalizeImageToOcrPng(imageBuffer)
  const { createWorker } = await import('tesseract.js')
  const worker = await createWorker('eng', 1, {
    cachePath: path.join(os.tmpdir(), 'visittrack-ocr-models'),
    logger: () => {},
    errorHandler: () => {},
  })
  try {
    const result = await worker.recognize(pngBuffer, {}, { tsv: true })
    const tsv = result.data.tsv || ''
    const items: PositionedItem[] = []

    for (const line of tsv.split(/\r?\n/).slice(1)) {
      const cols = line.split('\t')
      if (cols.length >= 12 && cols[0] === '5') {
        const text = cols[11]?.trim()
        if (!text) continue
        items.push({
          x: Number(cols[6]) || 0,
          y: Number(cols[7]) || 0,
          width: Number(cols[8]) || 10,
          height: Number(cols[9]) || 12,
          text,
        })
      }
    }
    return { items, rawText: result.data.text || '' }
  } finally {
    await worker.terminate()
  }
}

async function extractImage(buffer: Buffer): Promise<ExtractedSheet[]> {
  const { items, rawText } = await ocrImageToItems(buffer)
  if (items.length > 0) {
    const tables = extractStructuredTablesFromPage(items, 1)
    if (tables.length > 0) {
      return tables.map((t, i) => ({
        ...t,
        name: t.name === 'Page 1' ? (i === 0 ? 'OCR Table' : `OCR Table ${i + 1}`) : t.name,
      }))
    }
  }
  const fallbackGrid = parseDelimitedText(rawText)
  const sheet = normalizeGridToSheet('OCR Table', fallbackGrid)
  if (!sheet) throw new Error('OCR could not detect readable text or tables in this image.')
  return [sheet]
}

function mergeSheetIntoList(targetSheets: ExtractedSheet[], incoming: ExtractedSheet[]) {
  for (const sheet of incoming) {
    const existing = targetSheets.find(
      (s) =>
        s.name === sheet.name &&
        s.headers.length === sheet.headers.length &&
        s.headers.every((h, idx) => h.toLowerCase() === sheet.headers[idx].toLowerCase()),
    )
    if (existing) {
      existing.rows.push(...sheet.rows)
    } else {
      targetSheets.push(sheet)
    }
  }
}

async function extractPdf(buffer: Buffer): Promise<ExtractedSheet[]> {
  const pdfjsPath = pathToFileURL(
    path.join(process.cwd(), 'node_modules/pdfjs-dist/legacy/build/pdf.mjs'),
  ).href
  const pdfjs = await import(/* webpackIgnore: true */ pdfjsPath)
  const workerPath = pathToFileURL(
    path.join(process.cwd(), 'node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs'),
  ).href
  if (pdfjs.GlobalWorkerOptions) {
    pdfjs.GlobalWorkerOptions.workerSrc = workerPath
  }

  const wasmUrl = pathToFileURL(path.join(process.cwd(), 'node_modules/pdfjs-dist/wasm/')).href
  const standardFontDataUrl = pathToFileURL(path.join(process.cwd(), 'node_modules/pdfjs-dist/standard_fonts/')).href

  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    wasmUrl,
    standardFontDataUrl,
    useSystemFonts: true,
    disableFontFace: true,
    verbosity: 0,
  })
  const doc = await loadingTask.promise
  const allSheets: ExtractedSheet[] = []

  try {
    for (let pageNum = 1; pageNum <= doc.numPages; pageNum += 1) {
      const page = await doc.getPage(pageNum)
      const viewport = page.getViewport({ scale: 1.0 })
      const textContent = await page.getTextContent()

      const items: PositionedItem[] = []
      for (const rawItem of textContent.items) {
        if ('str' in rawItem && rawItem.str.trim()) {
          const tx = rawItem.transform
          items.push({
            text: rawItem.str,
            x: tx[4],
            y: viewport.height - tx[5],
            width: rawItem.width || rawItem.str.length * 5,
            height: rawItem.height || Math.abs(tx[3]) || 11,
          })
        }
      }

      const totalChars = items.reduce((sum, i) => sum + i.text.trim().length, 0)
      let pageSheets: ExtractedSheet[] = []

      if (totalChars >= 12) {
        pageSheets = extractStructuredTablesFromPage(items, pageNum)
      } else {
        const { createCanvas } = await import('@napi-rs/canvas')
        const scale = 2.0
        const renderViewport = page.getViewport({ scale })
        const canvas = createCanvas(Math.ceil(renderViewport.width), Math.ceil(renderViewport.height))
        const ctx = canvas.getContext('2d')
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        await page.render({ canvasContext: ctx as unknown as CanvasRenderingContext2D, viewport: renderViewport }).promise
        const pngBuf = canvas.toBuffer('image/png')
        const ocrRes = await ocrImageToItems(pngBuf)
        if (ocrRes.items.length > 0) {
          pageSheets = extractStructuredTablesFromPage(ocrRes.items, pageNum)
        } else {
          const fallback = normalizeGridToSheet(`Page ${pageNum}`, parseDelimitedText(ocrRes.rawText))
          if (fallback) pageSheets = [fallback]
        }
      }

      mergeSheetIntoList(allSheets, pageSheets)
    }
  } finally {
    if (typeof (doc as { destroy?: () => Promise<void> }).destroy === 'function') {
      await (doc as { destroy: () => Promise<void> }).destroy()
    } else if (typeof loadingTask.destroy === 'function') {
      await loadingTask.destroy()
    }
  }

  if (allSheets.length === 0) {
    throw new Error('Could not extract any tables or text from this PDF.')
  }
  return allSheets
}

export async function extractTablesFromBuffer(buffer: Buffer, filename: string): Promise<ExtractionResult> {
  const fileType = await detectFileTypeByContent(buffer, filename)
  let sheets: ExtractedSheet[]

  switch (fileType) {
    case 'CSV':
    case 'TXT':
      sheets = extractCsvOrTxt(buffer, fileType)
      break
    case 'XLSX':
    case 'XLS':
      sheets = await extractXlsxOrXls(buffer, fileType)
      break
    case 'DOCX':
      sheets = await extractDocx(buffer)
      break
    case 'DOC':
      sheets = extractLegacyDoc(buffer)
      break
    case 'IMAGE':
      sheets = await extractImage(buffer)
      break
    case 'PDF':
      sheets = await extractPdf(buffer)
      break
  }

  return { fileType, sheets }
}

export async function buildExcelFromExtractedSheets(
  sheets: ExtractedSheet[],
  branding?: ExcelBranding,
): Promise<Buffer> {
  return buildWorkbookBuffer(
    sheets.map((s) => {
      const keys = s.headers.map((_, idx) => `c${idx}`)
      return {
        name: s.name,
        columns: s.headers.map((h, idx) => ({
          header: h,
          key: keys[idx],
          width: Math.max(12, Math.min(38, h.length + 5)),
        })),
        rows: s.rows.map((row) => {
          const obj: Record<string, unknown> = {}
          keys.forEach((k, idx) => {
            obj[k] = parseTypedCell(row[idx] ?? '')
          })
          return obj
        }),
      }
    }),
    branding,
  )
}
