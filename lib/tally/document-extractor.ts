import crypto from 'node:crypto'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import ExcelJS from 'exceljs'
import JSZip from 'jszip'
import * as XLSX from 'xlsx'
import {
  buildVisualLines,
  DetectedFileType,
  detectFileTypeByContent,
  ExtractedSheet,
  extractStructuredTablesFromPage,
  parseDelimitedText,
  PositionedItem,
  VisualLine,
} from '@/lib/convert-to-excel'
import { cropAndZoomCanvasRegion, generatePreprocessedVariants } from '@/lib/tally/image-preprocessor'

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

async function renderImageBufferWithRotation(
  imageBuffer: Buffer,
  rotateDeg: 0 | 90 | 180 | 270,
  enhanceContrast: boolean,
): Promise<Buffer> {
  const { createCanvas, loadImage } = await import('@napi-rs/canvas')

  const isTiff =
    imageBuffer.length >= 4 &&
    ((imageBuffer[0] === 0x49 && imageBuffer[1] === 0x49 && imageBuffer[2] === 0x2a && imageBuffer[3] === 0x00) ||
      (imageBuffer[0] === 0x4d && imageBuffer[1] === 0x4d && imageBuffer[2] === 0x00 && imageBuffer[3] === 0x2a))

  let srcCanvas: import('@napi-rs/canvas').Canvas
  if (isTiff) {
    const utifMod = await import('utif')
    const UTIF = ((utifMod as unknown as { default?: typeof utifMod }).default ?? utifMod) as typeof utifMod
    const ifds = UTIF.decode(imageBuffer)
    if (!ifds || ifds.length === 0) throw new Error('Could not decode TIFF image.')
    UTIF.decodeImage(imageBuffer, ifds[0])
    const rgba = UTIF.toRGBA8(ifds[0])
    const srcW = Math.max(1, ifds[0].width)
    const srcH = Math.max(1, ifds[0].height)
    srcCanvas = createCanvas(srcW, srcH)
    const rawCtx = srcCanvas.getContext('2d')
    const imgData = rawCtx.createImageData(srcW, srcH)
    imgData.data.set(rgba)
    rawCtx.putImageData(imgData, 0, 0)
  } else {
    let img
    try {
      img = await loadImage(imageBuffer)
    } catch {
      throw new Error('Could not decode image. Ensure it is a valid JPG, PNG, WEBP, BMP, TIFF, or AVIF file.')
    }
    const srcW = Math.max(1, img.width)
    const srcH = Math.max(1, img.height)
    const scale = srcW < 1400 ? Math.min(3.8, 2200 / srcW) : srcW > 2800 ? 2800 / srcW : 1
    const w = Math.round(srcW * scale)
    const h = Math.round(srcH * scale)
    srcCanvas = createCanvas(w, h)
    const sctx = srcCanvas.getContext('2d')
    sctx.fillStyle = '#FFFFFF'
    sctx.fillRect(0, 0, w, h)
    sctx.drawImage(img, 0, 0, w, h)
  }

  if (enhanceContrast) {
    const sctx = srcCanvas.getContext('2d')
    const imgData = sctx.getImageData(0, 0, srcCanvas.width, srcCanvas.height)
    const d = imgData.data
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
      // High-contrast luminance boost preserving legible midtones
      const stretched = lum < 95 ? Math.max(0, lum * 0.45) : lum > 185 ? 255 : ((lum - 95) / 90) * 255
      const v = Math.max(0, Math.min(255, Math.round(stretched)))
      d[i] = v
      d[i + 1] = v
      d[i + 2] = v
    }
    sctx.putImageData(imgData, 0, 0)
  }

  if (rotateDeg === 0) {
    return srcCanvas.toBuffer('image/png')
  }

  const swap = rotateDeg === 90 || rotateDeg === 270
  const outW = swap ? srcCanvas.height : srcCanvas.width
  const outH = swap ? srcCanvas.width : srcCanvas.height
  const outCanvas = createCanvas(outW, outH)
  const octx = outCanvas.getContext('2d')
  octx.fillStyle = '#FFFFFF'
  octx.fillRect(0, 0, outW, outH)
  octx.translate(outW / 2, outH / 2)
  octx.rotate((rotateDeg * Math.PI) / 180)
  octx.drawImage(srcCanvas, -srcCanvas.width / 2, -srcCanvas.height / 2)
  return outCanvas.toBuffer('image/png')
}

async function runOcrWithWorker(
  worker: Awaited<ReturnType<(typeof import('tesseract.js'))['createWorker']>>,
  pngBuffer: Buffer,
): Promise<{ items: PositionedItem[]; rawText: string; avgConfidence: number; validWordCount: number }> {
  const result = await worker.recognize(pngBuffer, {}, { tsv: true })
  const tsv = result.data.tsv || ''
  const items: PositionedItem[] = []
  let confSum = 0
  let confCount = 0
  let alphaNumWords = 0

  for (const line of tsv.split(/\r?\n/).slice(1)) {
    const cols = line.split('\t')
    if (cols.length >= 12 && cols[0] === '5') {
      const text = cols[11]?.trim()
      if (!text) continue
      const conf = Number(cols[10])
      if (Number.isFinite(conf) && conf >= 0) {
        confSum += conf
        confCount += 1
      }
      if (/[A-Za-z0-9]{2,}/.test(text)) {
        alphaNumWords += 1
      }
      items.push({
        x: Number(cols[6]) || 0,
        y: Number(cols[7]) || 0,
        width: Number(cols[8]) || 10,
        height: Number(cols[9]) || 12,
        text,
      })
    }
  }

  const avgConfidence = confCount > 0 ? Math.round((confSum / confCount) * 10) / 10 : Number(result.data.confidence || 0)
  return { items, rawText: result.data.text || '', avgConfidence, validWordCount: alphaNumWords }
}

async function ocrSmartWithOrientation(
  imageBuffer: Buffer,
  sharedWorker?: Awaited<ReturnType<(typeof import('tesseract.js'))['createWorker']>>,
  isScannedPdf = false,
): Promise<{
  items: PositionedItem[]
  rawText: string
  supplementalText: string
  avgConfidence: number
  rotationDeg: number
}> {
  const { createWorker } = await import('tesseract.js')
  const ownWorker = !sharedWorker
  const worker =
    sharedWorker ??
    (await createWorker('eng', 1, {
      cachePath: path.join(os.tmpdir(), 'visittrack-ocr-models'),
      logger: () => {},
      errorHandler: () => {},
    }))

  try {
    const scoreRun = (r: { avgConfidence: number; validWordCount: number }) =>
      r.validWordCount * 1.8 + r.avgConfidence * 0.75

    // Scanned PDFs are already upright crisp bitmaps: run balanced/high-DPI pass cleanly
    if (isScannedPdf) {
      const png0 = await renderImageBufferWithRotation(imageBuffer, 0, false)
      let best = await runOcrWithWorker(worker, png0)
      if (best.avgConfidence < 72) {
        const enh = await renderImageBufferWithRotation(imageBuffer, 0, true)
        const cand = await runOcrWithWorker(worker, enh)
        if (scoreRun(cand) > scoreRun(best)) best = cand
      }
      return {
        items: best.items,
        rawText: best.rawText,
        supplementalText: '',
        avgConfidence: Math.max(0, Math.min(100, Math.round(best.avgConfidence))),
        rotationDeg: 0,
      }
    }

    // Camera photos / scans: compare clean smooth grayscale upscale vs adaptive illumination + ink-boost
    const smoothPng = await renderImageBufferWithRotation(imageBuffer, 0, false)
    let best = await runOcrWithWorker(worker, smoothPng)
    let bestDeg: 0 | 90 | 180 | 270 = 0
    const extraTexts: string[] = [best.rawText]

    const variants0 = await generatePreprocessedVariants(imageBuffer, 0)
    const primaryRun = await runOcrWithWorker(worker, variants0.primary.pngBuffer)
    extraTexts.push(primaryRun.rawText)
    if (scoreRun(primaryRun) > scoreRun(best)) {
      best = primaryRun
    }

    if (best.avgConfidence < 78 || best.validWordCount < 45) {
      const gridRun = await runOcrWithWorker(worker, variants0.gridClean.pngBuffer)
      extraTexts.push(gridRun.rawText)
      if (scoreRun(gridRun) > scoreRun(best)) {
        best = gridRun
      }

      const inkRun = await runOcrWithWorker(worker, variants0.inkBoost.pngBuffer)
      extraTexts.push(inkRun.rawText)
      if (scoreRun(inkRun) > scoreRun(best)) {
        best = inkRun
      }

      // Multi-column zone sweep (header, parties, item lines, totals) at 1.8x balanced contrast prevents cross-column interleaving
      const { PSM } = await import('tesseract.js')
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK })
      const zones = [
        { x: 0.0, y: 0.0, w: 1.0, h: 0.25 }, // top letterhead & document title
        { x: 0.0, y: 0.12, w: 0.56, h: 0.36 }, // upper-left party & consignee block
        { x: 0.44, y: 0.12, w: 0.56, h: 0.34 }, // upper-right doc no / date / transport
        { x: 0.02, y: 0.26, w: 0.96, h: 0.32 }, // middle inventory / line items band
        { x: 0.48, y: 0.48, w: 0.52, h: 0.32 }, // lower-right tax & total summary box
      ]
      for (const z of zones) {
        try {
          const zPng = await cropAndZoomCanvasRegion(variants0.canvas, z, 1.8, 'balanced')
          const zRes = await worker.recognize(zPng)
          if (zRes.data.text?.trim()) extraTexts.push(zRes.data.text.trim())
        } catch {
          // ignore micro-crop failures
        }
      }
      await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO })
    }

    // Check coarse 90/270/180 rotations when upright text lacks standard keywords or has very few valid words
    const hasReadableHeaderWords = /\b(?:invoice|bill|total|amount|date|gst|challan|statement|receipt|payment|ledger|balance)\b/i.test(
      best.rawText,
    )
    if (!hasReadableHeaderWords || best.validWordCount < 28 || (best.avgConfidence < 46 && best.validWordCount < 55)) {
      const rotations: Array<90 | 270 | 180> = [90, 270, 180]
      for (const deg of rotations) {
        const rotPng = await renderImageBufferWithRotation(imageBuffer, deg, false)
        const cand = await runOcrWithWorker(worker, rotPng)
        if (scoreRun(cand) > scoreRun(best) + 10) {
          best = cand
          bestDeg = deg
        }
        if (best.avgConfidence >= 72 && best.validWordCount >= 22) break
      }
    }

    return {
      items: best.items,
      rawText: best.rawText,
      supplementalText: extraTexts.filter(Boolean).join('\n'),
      avgConfidence: Math.max(0, Math.min(100, Math.round(best.avgConfidence))),
      rotationDeg: bestDeg,
    }
  } finally {
    if (ownWorker) {
      await worker.terminate()
    }
  }
}

function linesFromRawText(rawText: string): VisualLine[] {
  const rows = rawText
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0)

  return rows.map((lineText, idx) => {
    const parts = lineText.split(/\s{2,}|\t+/).filter((p) => p.trim().length > 0)
    let curX = 10
    const cells = parts.map((p) => {
      const w = Math.max(20, p.length * 6)
      const cell = { x: curX, endX: curX + w, text: p.trim() }
      curX += w + 18
      return cell
    })
    return {
      y: (idx + 1) * 16,
      height: 12,
      fullText: lineText.trim(),
      cells: cells.length > 0 ? cells : [{ x: 10, endX: 200, text: lineText.trim() }],
    }
  })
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
  const doc = await loadingTask.promise
  const pages: ExtractedPageArtifact[] = []
  let sharedOcrWorker: Awaited<ReturnType<(typeof import('tesseract.js'))['createWorker']>> | null = null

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
        // Scanned PDF page: render at high DPI (2.8x for standard letter/A4) so decimals & punctuation decode crisply
        const { createCanvas } = await import('@napi-rs/canvas')
        const dpiScale = viewport.width < 850 ? 2.8 : 2.1
        const renderViewport = page.getViewport({ scale: dpiScale })
        const canvas = createCanvas(Math.ceil(renderViewport.width), Math.ceil(renderViewport.height))
        const ctx = canvas.getContext('2d')
        ctx.fillStyle = '#FFFFFF'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        await page.render({ canvasContext: ctx as unknown as CanvasRenderingContext2D, viewport: renderViewport }).promise
        const pngBuf = canvas.toBuffer('image/png')

        if (!sharedOcrWorker) {
          const { createWorker } = await import('tesseract.js')
          sharedOcrWorker = await createWorker('eng', 1, {
            cachePath: path.join(os.tmpdir(), 'visittrack-ocr-models'),
            logger: () => {},
            errorHandler: () => {},
          })
        }
        const ocr = await ocrSmartWithOrientation(pngBuf, sharedOcrWorker, true)
        const textLines = ocr.items.length > 0 ? buildVisualLines(ocr.items) : linesFromRawText(ocr.rawText)
        const tables = ocr.items.length > 0 ? extractStructuredTablesFromPage(ocr.items, pageNum) : []

        pages.push({
          pageNumber: pageNum,
          textLines,
          fullText: textLines.length > 0 ? textLines.map((l) => l.fullText).join('\n') : ocr.rawText.trim(),
          tables,
          ocrConfidence: ocr.avgConfidence,
          rotationAppliedDeg: ocr.rotationDeg,
          isTabularSource: false,
        })
      }
    }
  } finally {
    if (sharedOcrWorker) {
      await sharedOcrWorker.terminate()
    }
    if (typeof (doc as { destroy?: () => Promise<void> }).destroy === 'function') {
      await (doc as { destroy: () => Promise<void> }).destroy()
    } else if (typeof loadingTask.destroy === 'function') {
      await loadingTask.destroy()
    }
  }

  return pages
}

async function extractImagePages(buffer: Buffer): Promise<ExtractedPageArtifact[]> {
  const ocr = await ocrSmartWithOrientation(buffer, undefined, false)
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
