import crypto from 'node:crypto'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import ExcelJS from 'exceljs'
import JSZip from 'jszip'
import * as XLSX from 'xlsx'
import { detectFileTypeByContent, type DetectedFileType } from '@/lib/convert-to-excel'
import { ocrBufferAdaptive, withSharedOcrWorker } from '@/lib/tally/node-ocr'
import {
  buildVisualLines,
  extractStructuredTablesFromPage,
  linesFromRawText,
  normalizeGridToSheet,
  parseDelimitedText,
  type ExtractedSheet,
  type PositionedItem,
  type VisualLine,
} from '@/lib/tally/table-reconstructor'

export type ExtractedPageArtifact = {
  pageNumber: number
  textLines: VisualLine[]
  fullText: string
  supplementalText?: string
  tables: ExtractedSheet[]
  ocrConfidence: number | null
  rotationAppliedDeg: number
  isTabularSource: boolean
}

export type SegmentedDocument = {
  id: string
  sourceFileName: string
  sourceFileType: DetectedFileType
  sourceFileSizeBytes: number
  pageRange: [number, number]
  pages: ExtractedPageArtifact[]
  combinedText: string
  supplementalText: string
  allLines: Array<{ page: number; line: VisualLine }>
  tables: ExtractedSheet[]
  ocrAvgConfidence: number | null
  rotationAppliedDeg: number
  layoutSignature: string
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
}

function gridToVisualLines(grid: unknown[][]): VisualLine[] {
  const lines: VisualLine[] = []
  grid.forEach((row, rIdx) => {
    const arr = Array.isArray(row) ? row : [row]
    if (!arr.some((c) => String(c ?? '').trim() !== '')) return
    const cells = arr
      .map((val, cIdx) => {
        const text = String(val ?? '').trim()
        return {
          x: 10 + cIdx * 120,
          endX: 120 + cIdx * 120,
          text,
        }
      })
      .filter((c) => c.text !== '')
    const fullText = cells.map((c) => c.text).join(' | ')
    if (fullText) {
      lines.push({
        y: (rIdx + 1) * 16,
        height: 12,
        fullText,
        cells,
      })
    }
  })
  return lines
}

function normalizeRawSheet(name: string, grid: unknown[][]): ExtractedSheet | null {
  const nonEmptyRows = grid
    .map((row) => (Array.isArray(row) ? row : [row]))
    .filter((row) => row.some((c) => String(c ?? '').trim() !== ''))
  if (nonEmptyRows.length === 0) return null
  const maxCols = Math.max(1, ...nonEmptyRows.map((r) => r.length))
  const headers = Array.from({ length: maxCols }, (_, i) => String(nonEmptyRows[0][i] ?? '').trim() || `Column ${i + 1}`)
  const rows = nonEmptyRows.slice(1).map((r) =>
    Array.from({ length: maxCols }, (_, i) => {
      const cell = r[i]
      if (cell instanceof Date) return cell.toISOString().slice(0, 10)
      return cell === null || cell === undefined ? '' : (cell as string | number | boolean)
    }),
  )
  return { name: name.slice(0, 31) || 'Sheet1', headers, rows }
}

async function extractSpreadsheetPages(buffer: Buffer, fileType: 'XLSX' | 'XLS' | 'CSV' | 'TXT'): Promise<ExtractedPageArtifact[]> {
  if (fileType === 'CSV' || fileType === 'TXT') {
    const grid = parseDelimitedText(buffer.toString('utf8'))
    const lines = fileType === 'CSV' ? gridToVisualLines(grid) : linesFromRawText(buffer.toString('utf8'))
    const sheet = normalizeRawSheet(fileType === 'CSV' ? 'CSV Data' : 'Text Data', grid)
    if (lines.length === 0 && !sheet) {
      throw new Error('The uploaded file does not contain readable accounting data.')
    }
    return [
      {
        pageNumber: 1,
        textLines: lines,
        fullText: lines.map((l) => l.fullText).join('\n'),
        tables: sheet ? [sheet] : [],
        ocrConfidence: null,
        rotationAppliedDeg: 0,
        isTabularSource: fileType === 'CSV',
      },
    ]
  }

  const pages: ExtractedPageArtifact[] = []
  if (fileType === 'XLSX') {
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(buffer as unknown as ArrayBuffer)
    let pageNum = 1
    wb.eachSheet((ws) => {
      const grid: unknown[][] = []
      ws.eachRow({ includeEmpty: false }, (row) => {
        const vals = Array.isArray(row.values) ? row.values.slice(1) : []
        grid.push(
          vals.map((cell) => {
            if (cell instanceof Date) return cell.toISOString().slice(0, 10)
            if (cell && typeof cell === 'object' && 'result' in cell) return (cell as { result: unknown }).result
            if (cell && typeof cell === 'object' && 'text' in cell) return (cell as { text: unknown }).text
            return cell
          }),
        )
      })
      const sheet = normalizeRawSheet(ws.name, grid)
      const lines = gridToVisualLines(grid)
      if (lines.length > 0 || sheet) {
        pages.push({
          pageNumber: pageNum++,
          textLines: lines,
          fullText: lines.map((l) => l.fullText).join('\n'),
          tables: sheet ? [sheet] : [],
          ocrConfidence: null,
          rotationAppliedDeg: 0,
          isTabularSource: true,
        })
      }
    })
  } else {
    const wb = XLSX.read(buffer, { type: 'buffer', cellDates: true })
    let pageNum = 1
    for (const name of wb.SheetNames) {
      const grid = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, defval: '' })
      const sheet = normalizeRawSheet(name, grid)
      const lines = gridToVisualLines(grid)
      if (lines.length > 0 || sheet) {
        pages.push({
          pageNumber: pageNum++,
          textLines: lines,
          fullText: lines.map((l) => l.fullText).join('\n'),
          tables: sheet ? [sheet] : [],
          ocrConfidence: null,
          rotationAppliedDeg: 0,
          isTabularSource: true,
        })
      }
    }
  }

  if (pages.length === 0) throw new Error('The spreadsheet contains no readable rows or tables.')
  return pages
}

async function extractDocxPages(buffer: Buffer): Promise<ExtractedPageArtifact[]> {
  const zip = await JSZip.loadAsync(buffer)
  const docXmlFile = zip.file('word/document.xml')
  if (!docXmlFile) throw new Error('Invalid DOCX document structure.')
  const xml = await docXmlFile.async('string')

  const tables: ExtractedSheet[] = []
  const tblMatches = xml.match(/<w:tbl[\s\S]*?<\/w:tbl>/g) ?? []
  tblMatches.forEach((tblXml, idx) => {
    const rowMatches = tblXml.match(/<w:tr[\s\S]*?<\/w:tr>/g) ?? []
    const grid: string[][] = []
    for (const trXml of rowMatches) {
      const cellMatches = trXml.match(/<w:tc[\s\S]*?<\/w:tc>/g) ?? []
      const rowCells = cellMatches.map((tcXml) => {
        const textRuns = tcXml.match(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g) ?? []
        return textRuns.map((t) => decodeXmlEntities(t.replace(/<[^>]+>/g, ''))).join('').trim()
      })
      if (rowCells.some((c) => c !== '')) grid.push(rowCells)
    }
    const sheet = normalizeRawSheet(`Table ${idx + 1}`, grid)
    if (sheet) tables.push(sheet)
  })

  // Extract FULL document text (paragraphs + table rows) via mammoth so headers above tables are always preserved
  const mammoth = await import('mammoth')
  const rawRes = await mammoth.extractRawText({ buffer })
  const rawText = (rawRes.value || '').trim()
  const lines = linesFromRawText(rawText)

  if (lines.length === 0 && tables.length === 0) {
    throw new Error('No readable text or tables found in the DOCX document.')
  }

  return [
    {
      pageNumber: 1,
      textLines: lines,
      fullText: rawText || lines.map((l) => l.fullText).join('\n'),
      tables,
      ocrConfidence: null,
      rotationAppliedDeg: 0,
      isTabularSource: false,
    },
  ]
}

function extractLegacyDocPages(buffer: Buffer): ExtractedPageArtifact[] {
  const rawText = buffer.toString('utf8')
  let cleanText = ''
  if (rawText.trimStart().startsWith('{\\rtf')) {
    cleanText = rawText
      .replace(/\\par[d]?/g, '\n')
      .replace(/\\tab/g, '  ')
      .replace(/\\[a-z]+-?\d*\s?/gi, '')
      .replace(/[{}]/g, '')
  } else {
    cleanText = buffer
      .toString('latin1')
      .replace(/[^\x20-\x7E\r\n\t]/g, ' ')
      .replace(/ {3,}/g, '  ')
  }
  const lines = linesFromRawText(cleanText)
  if (lines.length === 0) throw new Error('Could not extract readable text from DOC file.')
  const sheet = normalizeRawSheet('DOC Content', parseDelimitedText(cleanText))
  return [
    {
      pageNumber: 1,
      textLines: lines,
      fullText: lines.map((l) => l.fullText).join('\n'),
      tables: sheet ? [sheet] : [],
      ocrConfidence: null,
      rotationAppliedDeg: 0,
      isTabularSource: false,
    },
  ]
}

async function extractPdfPages(buffer: Buffer): Promise<ExtractedPageArtifact[]> {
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
  const cMapUrl = pathToFileURL(path.join(process.cwd(), 'node_modules/pdfjs-dist/cmaps/')).href

  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    wasmUrl,
    standardFontDataUrl,
    cMapUrl,
    cMapPacked: true,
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
    throw new Error('Could not read the PDF structure. The file may be corrupted or unsupported.')
  }

  const pages: ExtractedPageArtifact[] = []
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
        if (totalChars >= 16) {
          const textLines = buildVisualLines(items)
          const tables = extractStructuredTablesFromPage(items, pageNum)
          pages.push({
            pageNumber: pageNum,
            textLines,
            fullText: textLines.map((l) => l.fullText).join('\n'),
            tables,
            ocrConfidence: null,
            rotationAppliedDeg: 0,
            isTabularSource: false,
          })
        } else {
          // Balanced 2.2x DPI (~1350-1650px wide) keeps decimal points crisp at ~40% less pixel area than 2.8x
          const dpiScale = viewport.width < 850 ? 2.2 : 1.7
          const renderViewport = page.getViewport({ scale: dpiScale })
          const canvas = createCanvas(Math.ceil(renderViewport.width), Math.ceil(renderViewport.height))
          const ctx = canvas.getContext('2d')
          ctx.fillStyle = '#FFFFFF'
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
      await withSharedOcrWorker(async (worker) => {
        for (const task of scannedTasks) {
          const ocr = await ocrBufferAdaptive(task.pngBuf, { isScannedPdf: true, worker })
          const textLines = ocr.items.length > 0 ? buildVisualLines(ocr.items) : linesFromRawText(ocr.rawText)
          const tables = ocr.items.length > 0 ? extractStructuredTablesFromPage(ocr.items, task.pageNumber) : []
          pages.push({
            pageNumber: task.pageNumber,
            textLines,
            fullText: textLines.length > 0 ? textLines.map((l) => l.fullText).join('\n') : ocr.rawText.trim(),
            tables,
            ocrConfidence: ocr.avgConfidence,
            rotationAppliedDeg: ocr.rotationDeg,
            isTabularSource: false,
          })
        }
      })
      pages.sort((a, b) => a.pageNumber - b.pageNumber)
    }
  } finally {
    if (typeof (doc as { destroy?: () => Promise<void> }).destroy === 'function') {
      await (doc as { destroy: () => Promise<void> }).destroy()
    } else if (typeof loadingTask.destroy === 'function') {
      await loadingTask.destroy()
    }
  }

  return pages
}

async function extractImagePages(buffer: Buffer): Promise<ExtractedPageArtifact[]> {
  const ocr = await ocrBufferAdaptive(buffer, { isScannedPdf: false })
  const textLines = ocr.items.length > 0 ? buildVisualLines(ocr.items) : linesFromRawText(ocr.rawText)
  const tables = ocr.items.length > 0 ? extractStructuredTablesFromPage(ocr.items, 1) : []
  return [
    {
      pageNumber: 1,
      textLines,
      fullText: textLines.length > 0 ? textLines.map((l) => l.fullText).join('\n') : ocr.rawText.trim(),
      supplementalText: ocr.supplementalText,
      tables,
      ocrConfidence: ocr.avgConfidence,
      rotationAppliedDeg: ocr.rotationDeg,
      isTabularSource: false,
    },
  ]
}

export async function extractDocumentPagesFromBuffer(
  buffer: Buffer,
  filename: string,
): Promise<{ fileType: DetectedFileType; pages: ExtractedPageArtifact[] }> {
  const fileType = await detectFileTypeByContent(buffer, filename)
  let pages: ExtractedPageArtifact[]

  switch (fileType) {
    case 'CSV':
    case 'TXT':
    case 'XLSX':
    case 'XLS':
      pages = await extractSpreadsheetPages(buffer, fileType)
      break
    case 'DOCX':
      pages = await extractDocxPages(buffer)
      break
    case 'DOC':
      pages = extractLegacyDocPages(buffer)
      break
    case 'IMAGE':
      pages = await extractImagePages(buffer)
      break
    case 'PDF':
      pages = await extractPdfPages(buffer)
      break
  }

  return { fileType, pages }
}

function quickPageDocSignals(text: string) {
  const invMatch = text.match(
    /(?:invoice|inv|bill|voucher|credit\s*note|debit\s*note|order)\s*(?:no\.?|number|#|:)\s*[:#\-]?\s*([A-Z0-9][A-Z0-9\/\-_]{1,28})/i,
  )
  const docNo = invMatch ? invMatch[1].trim().toUpperCase() : null
  const pageFrac = text.match(/\bpage\s*(\d+)\s*(?:of|\/)\s*(\d+)\b/i)
  const pageCur = pageFrac ? Number(pageFrac[1]) : null
  const hasDocHeader = /\b(tax\s+invoice|retail\s+invoice|gst\s+invoice|export\s+invoice|purchase\s+bill|credit\s+note|debit\s+note|sales\s+order|purchase\s+order|payment\s+voucher|receipt\s+voucher)\b/i.test(
    text,
  )
  const hasFinalTotal = /\b(grand\s+total|total\s+invoice\s+value|net\s+payable|invoice\s+total|amount\s+chargeable|authorized\s+signatory)\b/i.test(
    text,
  )
  const isBankStatement =
    /\b(statement\s+of\s+account|bank\s+statement|account\s+statement|opening\s+balance|closing\s+balance)\b/i.test(text) &&
    /\b(debit|withdrawal|dr)\b/i.test(text) &&
    /\b(credit|deposit|cr)\b/i.test(text)
  return { docNo, pageCur, hasDocHeader, hasFinalTotal, isBankStatement }
}

function computeLayoutSignature(pages: ExtractedPageArtifact[], fileType: DetectedFileType): string {
  const firstLines = pages[0]?.textLines.slice(0, 8).map((l) => l.fullText.replace(/[0-9]+/g, '#')).join('|') || fileType
  const headers = pages
    .flatMap((p) => p.tables.map((t) => t.headers.join(',')))
    .slice(0, 3)
    .join('||')
  return crypto.createHash('sha1').update(`${fileType}:${headers}:${firstLines}`).digest('hex').slice(0, 16)
}

function buildSegmentedDocument(
  fileIndex: number,
  docIndex: number,
  filename: string,
  fileType: DetectedFileType,
  fileSizeBytes: number,
  pages: ExtractedPageArtifact[],
): SegmentedDocument {
  const pageRange: [number, number] = [pages[0].pageNumber, pages[pages.length - 1].pageNumber]
  const combinedText = pages.map((p) => p.fullText).filter(Boolean).join('\n--- PAGE BREAK ---\n')
  const supplementalText = pages.map((p) => p.supplementalText || '').filter(Boolean).join('\n--- PAGE BREAK ---\n')
  const allLines = pages.flatMap((p) => p.textLines.map((line) => ({ page: p.pageNumber, line })))
  const tables = pages.flatMap((p) => p.tables)
  const ocrScores = pages.map((p) => p.ocrConfidence).filter((c): c is number => c !== null)
  const ocrAvgConfidence = ocrScores.length > 0 ? Math.round(ocrScores.reduce((a, b) => a + b, 0) / ocrScores.length) : null
  const rotationAppliedDeg = pages.find((p) => p.rotationAppliedDeg !== 0)?.rotationAppliedDeg ?? 0

  return {
    id: `doc-${fileIndex}-${docIndex}-${crypto.randomUUID().slice(0, 8)}`,
    sourceFileName: filename,
    sourceFileType: fileType,
    sourceFileSizeBytes: fileSizeBytes,
    pageRange,
    pages,
    combinedText,
    supplementalText,
    allLines,
    tables,
    ocrAvgConfidence,
    rotationAppliedDeg,
    layoutSignature: computeLayoutSignature(pages, fileType),
  }
}

/**
 * Splits a multi-page uploaded file into logical documents:
 * - Multiple separate invoices inside one PDF become independent SegmentedDocuments.
 * - Multi-page continuation of ONE invoice ("Page 2 of 2", same Invoice No, or continuation lines) stays merged.
 * - Multi-page Bank Statements or Ledger Reports stay unified as ONE SegmentedDocument.
 * - Multi-sheet Spreadsheets keep sheets together unless worksheets explicitly represent unrelated standalone documents.
 */
export function segmentPagesIntoDocuments(
  fileIndex: number,
  filename: string,
  fileType: DetectedFileType,
  fileSizeBytes: number,
  pages: ExtractedPageArtifact[],
): SegmentedDocument[] {
  if (pages.length <= 1) {
    return [buildSegmentedDocument(fileIndex, 0, filename, fileType, fileSizeBytes, pages)]
  }

  // Spreadsheets with multiple tabs stay in one logical batch OR split if each tab looks like separate document
  if (fileType === 'XLSX' || fileType === 'XLS') {
    const groups: ExtractedPageArtifact[][] = []
    for (const p of pages) {
      const sheetSignals = quickPageDocSignals(p.fullText)
      const prev = groups[groups.length - 1]
      if (!prev) {
        groups.push([p])
        continue
      }
      const prevSig = quickPageDocSignals(prev[prev.length - 1].fullText)
      if (sheetSignals.isBankStatement && prevSig.isBankStatement) {
        prev.push(p)
      } else if (sheetSignals.docNo && prevSig.docNo && sheetSignals.docNo !== prevSig.docNo) {
        groups.push([p])
      } else {
        prev.push(p)
      }
    }
    return groups.map((g, idx) => buildSegmentedDocument(fileIndex, idx, filename, fileType, fileSizeBytes, g))
  }

  // PDF multi-page segmentation
  const groups: ExtractedPageArtifact[][] = [[pages[0]]]
  for (let i = 1; i < pages.length; i += 1) {
    const prevGroup = groups[groups.length - 1]
    const prevPage = prevGroup[prevGroup.length - 1]
    const curPage = pages[i]

    const prevSig = quickPageDocSignals(prevPage.fullText)
    const curSig = quickPageDocSignals(curPage.fullText)

    // Same bank statement continues across pages
    if (prevSig.isBankStatement && (curSig.isBankStatement || !curSig.hasDocHeader)) {
      prevGroup.push(curPage)
      continue
    }

    // Explicit "Page 2 of N", "Page 3 of N" continues current doc unless invoice number changed
    if (curSig.pageCur !== null && curSig.pageCur > 1 && (!curSig.docNo || !prevSig.docNo || curSig.docNo === prevSig.docNo)) {
      prevGroup.push(curPage)
      continue
    }

    // Same document number on next page -> continuation of multi-page invoice
    if (curSig.docNo && prevSig.docNo && curSig.docNo === prevSig.docNo) {
      prevGroup.push(curPage)
      continue
    }

    // Page 1 of X explicitly starts a brand-new invoice
    if (curSig.pageCur === 1 && i > 0) {
      groups.push([curPage])
      continue
    }

    // New document header with different doc number starts a new invoice
    if (curSig.docNo && prevSig.docNo && curSig.docNo !== prevSig.docNo) {
      groups.push([curPage])
      continue
    }

    if (curSig.hasDocHeader && curSig.docNo && prevSig.hasFinalTotal) {
      groups.push([curPage])
      continue
    }

    // Otherwise if previous page did NOT finish with a Grand Total / Signatory and current page has no new invoice no,
    // treat as continuation page of the multi-page invoice!
    if (!prevSig.hasFinalTotal && !curSig.hasDocHeader) {
      prevGroup.push(curPage)
      continue
    }

    // Ambiguous new page with header -> treat as separate document
    if (curSig.hasDocHeader && curSig.docNo) {
      groups.push([curPage])
    } else {
      prevGroup.push(curPage)
    }
  }

  return groups.map((g, idx) => buildSegmentedDocument(fileIndex, idx, filename, fileType, fileSizeBytes, g))
}
