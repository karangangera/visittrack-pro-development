import path from 'node:path'
import { pathToFileURL } from 'node:url'
import ExcelJS from 'exceljs'
import JSZip from 'jszip'
import * as XLSX from 'xlsx'
import { buildWorkbookBuffer, ExcelBranding } from '@/lib/excel'
import { ocrBufferAdaptive, withSharedOcrWorker } from '@/lib/tally/node-ocr'
import {
  buildVisualLines,
  extractStructuredTablesFromPage,
  normalizeGridToSheet,
  parseDelimitedText,
  parseTypedCell,
  type CellSpan,
  type ExtractedSheet,
  type PositionedItem,
  type VisualLine,
} from '@/lib/tally/table-reconstructor'

export {
  buildVisualLines,
  extractStructuredTablesFromPage,
  parseDelimitedText,
  parseTypedCell,
  type CellSpan,
  type ExtractedSheet,
  type PositionedItem,
  type VisualLine,
}

export type DetectedFileType = 'IMAGE' | 'PDF' | 'CSV' | 'DOCX' | 'DOC' | 'XLSX' | 'XLS' | 'TXT'

export type ExtractionResult = {
  fileType: DetectedFileType
  sheets: ExtractedSheet[]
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

export async function ocrImageToItems(imageBuffer: Buffer): Promise<{ items: PositionedItem[]; rawText: string }> {
  const ocr = await ocrBufferAdaptive(imageBuffer, { isScannedPdf: false })
  return { items: ocr.items, rawText: ocr.rawText }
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
  let doc: Awaited<typeof loadingTask.promise>
  try {
    doc = await loadingTask.promise
  } catch (err) {
    const msg = err instanceof Error ? err.message : ''
    if (/password/i.test(msg) || (err as { name?: string })?.name === 'PasswordException') {
      throw new Error('This PDF is password-protected. Unlock the PDF first and upload again.')
    }
    throw new Error('Could not read this PDF. The file may be corrupted.')
  }
  const allSheets: ExtractedSheet[] = []
  const scannedTasks: Array<{ pageNumber: number; pngBuf: Buffer }> = []

  try {
    const { createCanvas } = await import('@napi-rs/canvas')
    for (let pageNum = 1; pageNum <= doc.numPages; pageNum += 1) {
      const page = await doc.getPage(pageNum)
      try {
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
        if (totalChars >= 12) {
          mergeSheetIntoList(allSheets, extractStructuredTablesFromPage(items, pageNum))
        } else {
          const dpiScale = viewport.width < 850 ? 2.1 : 1.7
          const renderViewport = page.getViewport({ scale: dpiScale })
          const canvas = createCanvas(Math.ceil(renderViewport.width), Math.ceil(renderViewport.height))
          const ctx = canvas.getContext('2d')
          ctx.fillStyle = '#ffffff'
          ctx.fillRect(0, 0, canvas.width, canvas.height)
          await page.render({ canvasContext: ctx as unknown as CanvasRenderingContext2D, viewport: renderViewport }).promise
          const pngBuf = canvas.toBuffer('image/png')
          canvas.width = 0
          canvas.height = 0
          scannedTasks.push({ pageNumber: pageNum, pngBuf })
        }
      } finally {
        if (typeof (page as { cleanup?: () => void }).cleanup === 'function') {
          (page as { cleanup: () => void }).cleanup()
        }
      }
    }

    if (scannedTasks.length > 0) {
      const scannedResults: Array<{ pageNumber: number; sheets: ExtractedSheet[] }> = []
      await withSharedOcrWorker(async (worker) => {
        for (const task of scannedTasks) {
          const ocrRes = await ocrBufferAdaptive(task.pngBuf, { isScannedPdf: true, worker })
          let pageSheets: ExtractedSheet[] = []
          if (ocrRes.items.length > 0) {
            pageSheets = extractStructuredTablesFromPage(ocrRes.items, task.pageNumber)
          } else {
            const fallback = normalizeGridToSheet(`Page ${task.pageNumber}`, parseDelimitedText(ocrRes.rawText))
            if (fallback) pageSheets = [fallback]
          }
          scannedResults.push({ pageNumber: task.pageNumber, sheets: pageSheets })
        }
      })
      scannedResults.sort((a, b) => a.pageNumber - b.pageNumber)
      for (const r of scannedResults) {
        mergeSheetIntoList(allSheets, r.sheets)
      }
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
