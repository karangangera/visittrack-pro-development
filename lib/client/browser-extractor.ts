'use client'

import {
  detectPaperBoundsFromProbe,
  estimateSkewDegreesFromProbe,
  isYellowDominantPaper,
  preprocessRgbaInPlace,
  type PreprocessMode,
} from '@/lib/tally/pixel-ops'
import {
  buildVisualLines,
  extractStructuredTablesFromPage,
  linesFromRawText,
  type ExtractedSheet,
  type PositionedItem,
  type VisualLine,
} from '@/lib/tally/table-reconstructor'

export type BrowserDetectedFileType = 'IMAGE' | 'PDF' | 'CSV' | 'DOCX' | 'DOC' | 'XLSX' | 'XLS' | 'TXT'

export type BrowserExtractedPageArtifact = {
  pageNumber: number
  textLines: VisualLine[]
  fullText: string
  supplementalText?: string
  tables: ExtractedSheet[]
  ocrConfidence: number | null
  rotationAppliedDeg: number
  isTabularSource: boolean
}

export type BrowserPreExtractedFile = {
  name: string
  fileType: BrowserDetectedFileType
  size: number
  pages: BrowserExtractedPageArtifact[]
}

export type ExtractionProgressEvent = {
  stage: 'preparing' | 'extracting' | 'ocr' | 'uploading' | 'analyzing'
  fileIndex: number
  totalFiles: number
  fileName: string
  pageNumber: number
  totalPages: number
  percent: number
  message: string
}

type BrowserTesseractWorker = Awaited<ReturnType<(typeof import('tesseract.js'))['createWorker']>>

const ACCOUNTING_KEYWORDS_RE =
  /\b(?:invoice|bill|total|amount|date|gst|gstin|challan|statement|receipt|payment|ledger|balance|qty|quantity|rate|price|labour|tax)\b/i

let sharedBrowserWorker: BrowserTesseractWorker | null = null
let browserWorkerInitPromise: Promise<BrowserTesseractWorker> | null = null
let browserWorkerIdleTimer: ReturnType<typeof setTimeout> | null = null

function clearBrowserIdleTimer() {
  if (browserWorkerIdleTimer) {
    clearTimeout(browserWorkerIdleTimer)
    browserWorkerIdleTimer = null
  }
}

export async function terminateBrowserOcrWorker(): Promise<void> {
  clearBrowserIdleTimer()
  const w = sharedBrowserWorker
  sharedBrowserWorker = null
  browserWorkerInitPromise = null
  if (w) {
    await w.terminate().catch(() => {})
  }
}

function scheduleBrowserWorkerCleanup() {
  clearBrowserIdleTimer()
  browserWorkerIdleTimer = setTimeout(() => {
    void terminateBrowserOcrWorker()
  }, 60_000)
}

async function getBrowserOcrWorker(onStatus?: (msg: string) => void): Promise<BrowserTesseractWorker> {
  clearBrowserIdleTimer()
  if (sharedBrowserWorker) return sharedBrowserWorker
  if (!browserWorkerInitPromise) {
    browserWorkerInitPromise = (async () => {
      onStatus?.('Initializing OCR engine (first load caches locally)...')
      const { createWorker } = await import('tesseract.js')
      const w = await createWorker('eng', 1, {
        logger: () => {},
        errorHandler: () => {},
      })
      sharedBrowserWorker = w
      return w
    })().catch((err) => {
      browserWorkerInitPromise = null
      throw err
    })
  }
  return browserWorkerInitPromise
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) {
    throw new DOMException('Conversion cancelled by user.', 'AbortError')
  }
}

function raceWithAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise
  throwIfAborted(signal)
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new DOMException('Conversion cancelled by user.', 'AbortError'))
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(
      (v) => {
        signal.removeEventListener('abort', onAbort)
        resolve(v)
      },
      (e) => {
        signal.removeEventListener('abort', onAbort)
        reject(signal.aborted ? new DOMException('Conversion cancelled by user.', 'AbortError') : e)
      },
    )
  })
}

export function detectBrowserFileKind(file: File): BrowserDetectedFileType | 'UNKNOWN' {
  const name = (file.name || '').toLowerCase()
  const mime = (file.type || '').toLowerCase()
  if (mime === 'application/pdf' || name.endsWith('.pdf')) return 'PDF'
  if (
    mime.startsWith('image/') ||
    /\.(jpg|jpeg|png|webp|bmp|tif|tiff|avif)$/i.test(name)
  ) {
    return 'IMAGE'
  }
  if (name.endsWith('.xlsx') || mime.includes('spreadsheetml')) return 'XLSX'
  if (name.endsWith('.xls') || mime === 'application/vnd.ms-excel') return 'XLS'
  if (name.endsWith('.csv') || name.endsWith('.tsv') || mime === 'text/csv') return 'CSV'
  if (name.endsWith('.docx') || mime.includes('wordprocessingml')) return 'DOCX'
  if (name.endsWith('.doc') || mime === 'application/msword') return 'DOC'
  if (name.endsWith('.txt') || mime === 'text/plain') return 'TXT'
  return 'UNKNOWN'
}

export function isHybridBrowserExtractable(file: File): boolean {
  const kind = detectBrowserFileKind(file)
  return kind === 'PDF' || kind === 'IMAGE'
}

type OcrPassResult = {
  items: PositionedItem[]
  rawText: string
  avgConfidence: number
  validWordCount: number
}

function scoreOcrRun(r: { avgConfidence: number; validWordCount: number; rawText: string }): number {
  const hasKeywords = ACCOUNTING_KEYWORDS_RE.test(r.rawText) ? 14 : 0
  return r.validWordCount * 1.8 + r.avgConfidence * 0.75 + hasKeywords
}

async function recognizeCanvasPass(
  worker: BrowserTesseractWorker,
  canvas: HTMLCanvasElement,
  signal?: AbortSignal,
): Promise<OcrPassResult> {
  throwIfAborted(signal)
  const result = await raceWithAbort(worker.recognize(canvas, {}, { tsv: true }), signal)
  throwIfAborted(signal)
  const tsv = result.data.tsv || ''
  const items: PositionedItem[] = []
  let confSum = 0
  let confCount = 0
  let validWordCount = 0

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
      if (/[A-Za-z0-9]{2,}/.test(text)) validWordCount += 1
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
  return { items, rawText: result.data.text || '', avgConfidence, validWordCount }
}

function releaseCanvas(c: HTMLCanvasElement) {
  c.width = 0
  c.height = 0
}

function renderVariantCanvas(src: HTMLCanvasElement, mode: PreprocessMode | 'smooth'): HTMLCanvasElement {
  const out = document.createElement('canvas')
  out.width = src.width
  out.height = src.height
  const octx = out.getContext('2d')!
  octx.drawImage(src, 0, 0)
  if (mode !== 'smooth') {
    const imgData = octx.getImageData(0, 0, out.width, out.height)
    preprocessRgbaInPlace(imgData.data, out.width, out.height, mode)
    octx.putImageData(imgData, 0, 0)
  }
  return out
}

function rotateHtmlCanvas(src: HTMLCanvasElement, deg: number): HTMLCanvasElement {
  if (Math.abs(deg) < 0.1) return src
  const swap = Math.abs(deg) === 90 || Math.abs(deg) === 270
  const outW = swap ? src.height : src.width
  const outH = swap ? src.width : src.height
  const out = document.createElement('canvas')
  out.width = outW
  out.height = outH
  const ctx = out.getContext('2d')!
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, outW, outH)
  ctx.translate(outW / 2, outH / 2)
  ctx.rotate((deg * Math.PI) / 180)
  ctx.drawImage(src, -src.width / 2, -src.height / 2)
  return out
}

async function decodeFileToCanvas(file: File, targetMinWidth = 1750, targetMaxWidth = 2250): Promise<HTMLCanvasElement> {
  const name = (file.name || '').toLowerCase()
  const isTiff = file.type === 'image/tiff' || /\.(tif|tiff)$/i.test(name)

  let srcCanvas: HTMLCanvasElement
  if (isTiff) {
    const utifMod = await import('utif')
    const UTIF = ((utifMod as unknown as { default?: typeof utifMod }).default ?? utifMod) as typeof utifMod
    const ab = await file.arrayBuffer()
    const ifds = UTIF.decode(ab)
    if (!ifds || ifds.length === 0) throw new Error('Could not decode TIFF image.')
    UTIF.decodeImage(ab, ifds[0])
    const rgba = UTIF.toRGBA8(ifds[0])
    srcCanvas = document.createElement('canvas')
    srcCanvas.width = Math.max(1, ifds[0].width)
    srcCanvas.height = Math.max(1, ifds[0].height)
    const sctx = srcCanvas.getContext('2d')!
    const imgData = sctx.createImageData(srcCanvas.width, srcCanvas.height)
    imgData.data.set(rgba)
    sctx.putImageData(imgData, 0, 0)
  } else if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file)
    try {
      const srcW = Math.max(1, bitmap.width)
      const srcH = Math.max(1, bitmap.height)
      const scale = srcW < targetMinWidth ? Math.min(3.2, targetMinWidth / srcW) : srcW > targetMaxWidth ? targetMaxWidth / srcW : 1
      const out = document.createElement('canvas')
      out.width = Math.max(1, Math.round(srcW * scale))
      out.height = Math.max(1, Math.round(srcH * scale))
      const ctx = out.getContext('2d')!
      ctx.fillStyle = '#FFFFFF'
      ctx.fillRect(0, 0, out.width, out.height)
      ctx.drawImage(bitmap, 0, 0, out.width, out.height)
      return out
    } finally {
      bitmap.close()
    }
  } else {
    const url = URL.createObjectURL(file)
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image()
        el.onload = () => resolve(el)
        el.onerror = () => reject(new Error('Could not decode image file.'))
        el.src = url
      })
      srcCanvas = document.createElement('canvas')
      srcCanvas.width = Math.max(1, img.naturalWidth || img.width)
      srcCanvas.height = Math.max(1, img.naturalHeight || img.height)
      srcCanvas.getContext('2d')!.drawImage(img, 0, 0)
    } finally {
      URL.revokeObjectURL(url)
    }
  }

  const srcW = Math.max(1, srcCanvas.width)
  const srcH = Math.max(1, srcCanvas.height)
  const scale = srcW < targetMinWidth ? Math.min(3.2, targetMinWidth / srcW) : srcW > targetMaxWidth ? targetMaxWidth / srcW : 1
  if (scale === 1) return srcCanvas
  const out = document.createElement('canvas')
  out.width = Math.max(1, Math.round(srcW * scale))
  out.height = Math.max(1, Math.round(srcH * scale))
  const octx = out.getContext('2d')!
  octx.fillStyle = '#FFFFFF'
  octx.fillRect(0, 0, out.width, out.height)
  octx.drawImage(srcCanvas, 0, 0, out.width, out.height)
  releaseCanvas(srcCanvas)
  return out
}

async function runAdaptiveCanvasOcr(
  rawCanvas: HTMLCanvasElement,
  isScannedPdf: boolean,
  signal?: AbortSignal,
  onStatus?: (msg: string) => void,
): Promise<{
  items: PositionedItem[]
  rawText: string
  supplementalText: string
  avgConfidence: number
  rotationDeg: number
}> {
  let working = rawCanvas
  let yellowPaper = false
  if (!isScannedPdf) {
    const probeW = 144
    const probeH = Math.max(1, Math.round((working.height / working.width) * probeW))
    const probe = document.createElement('canvas')
    probe.width = probeW
    probe.height = probeH
    const pctx = probe.getContext('2d')!
    pctx.drawImage(working, 0, 0, probeW, probeH)
    const bounds = detectPaperBoundsFromProbe(
      pctx.getImageData(0, 0, probeW, probeH).data,
      probeW,
      probeH,
      working.width,
      working.height,
    )
    releaseCanvas(probe)
    if (bounds.cropped) {
      const cropped = document.createElement('canvas')
      cropped.width = bounds.w
      cropped.height = bounds.h
      cropped.getContext('2d')!.drawImage(working, bounds.x, bounds.y, bounds.w, bounds.h, 0, 0, bounds.w, bounds.h)
      if (working !== rawCanvas) releaseCanvas(working)
      working = cropped
    }

    const skewW = 240
    const skewH = Math.max(1, Math.round((working.height / working.width) * skewW))
    const skewProbe = document.createElement('canvas')
    skewProbe.width = skewW
    skewProbe.height = skewH
    const sctx = skewProbe.getContext('2d')!
    sctx.drawImage(working, 0, 0, skewW, skewH)
    const skewDeg = estimateSkewDegreesFromProbe(sctx.getImageData(0, 0, skewW, skewH).data, skewW, skewH)
    releaseCanvas(skewProbe)
    if (skewDeg !== 0) {
      const deskewed = rotateHtmlCanvas(working, skewDeg)
      if (working !== rawCanvas) releaseCanvas(working)
      working = deskewed
    }

    const colorData = working.getContext('2d')!.getImageData(0, 0, working.width, working.height).data
    yellowPaper = isYellowDominantPaper(colorData, working.width, working.height)
  }

  try {
    const worker = await getBrowserOcrWorker(onStatus)
    throwIfAborted(signal)

    if (isScannedPdf) {
      let best = await recognizeCanvasPass(worker, working, signal)
      if (best.avgConfidence < 76 || best.validWordCount < 25) {
        const balancedCanvas = renderVariantCanvas(working, 'balanced')
        try {
          const cand = await recognizeCanvasPass(worker, balancedCanvas, signal)
          if (scoreOcrRun(cand) > scoreOcrRun(best)) best = cand
        } finally {
          releaseCanvas(balancedCanvas)
        }
      }
      scheduleBrowserWorkerCleanup()
      return {
        items: best.items,
        rawText: best.rawText,
        supplementalText: '',
        avgConfidence: Math.max(0, Math.min(100, Math.round(best.avgConfidence))),
        rotationDeg: 0,
      }
    }

    const extraTexts: string[] = []
    let bestDeg = 0
    const pass1Canvas = yellowPaper ? renderVariantCanvas(working, 'yellow_clean') : working
    let best: OcrPassResult
    try {
      best = await recognizeCanvasPass(worker, pass1Canvas, signal)
    } finally {
      if (pass1Canvas !== working) releaseCanvas(pass1Canvas)
    }
    extraTexts.push(best.rawText)

    if (best.avgConfidence >= 82 && best.validWordCount >= 28 && ACCOUNTING_KEYWORDS_RE.test(best.rawText)) {
      scheduleBrowserWorkerCleanup()
      return {
        items: best.items,
        rawText: best.rawText,
        supplementalText: extraTexts.join('\n'),
        avgConfidence: Math.max(0, Math.min(100, Math.round(best.avgConfidence))),
        rotationDeg: 0,
      }
    }

    const secondMode: PreprocessMode = yellowPaper ? 'balanced' : 'ink_boost'
    const pass2Canvas = renderVariantCanvas(working, secondMode)
    try {
      const pass2 = await recognizeCanvasPass(worker, pass2Canvas, signal)
      extraTexts.push(pass2.rawText)
      if (scoreOcrRun(pass2) > scoreOcrRun(best)) best = pass2
    } finally {
      releaseCanvas(pass2Canvas)
    }

    if (best.avgConfidence < 64 && !yellowPaper) {
      const pass3Canvas = renderVariantCanvas(working, 'grid_clean')
      try {
        const pass3 = await recognizeCanvasPass(worker, pass3Canvas, signal)
        extraTexts.push(pass3.rawText)
        if (scoreOcrRun(pass3) > scoreOcrRun(best)) best = pass3
      } finally {
        releaseCanvas(pass3Canvas)
      }
    }

    if ((!ACCOUNTING_KEYWORDS_RE.test(best.rawText) && best.avgConfidence < 72) || best.validWordCount < 22) {
      for (const deg of [90, 270, 180] as const) {
        const rotCanvas = rotateHtmlCanvas(rawCanvas, deg)
        const rotBalanced = renderVariantCanvas(rotCanvas, 'balanced')
        releaseCanvas(rotCanvas)
        try {
          const cand = await recognizeCanvasPass(worker, rotBalanced, signal)
          if (scoreOcrRun(cand) > scoreOcrRun(best) + 12) {
            best = cand
            bestDeg = deg
            extraTexts.push(cand.rawText)
          }
          if (best.avgConfidence >= 72 && best.validWordCount >= 22) break
        } finally {
          releaseCanvas(rotBalanced)
        }
      }
    }

    scheduleBrowserWorkerCleanup()
    return {
      items: best.items,
      rawText: best.rawText,
      supplementalText: extraTexts.filter(Boolean).join('\n'),
      avgConfidence: Math.max(0, Math.min(100, Math.round(best.avgConfidence))),
      rotationDeg: bestDeg,
    }
  } finally {
    if (working !== rawCanvas) releaseCanvas(working)
  }
}

async function extractPdfFileInBrowser(
  file: File,
  fileIdx: number,
  totalFiles: number,
  signal?: AbortSignal,
  onProgress?: (e: ExtractionProgressEvent) => void,
): Promise<BrowserPreExtractedFile> {
  const pdfjs = await import('pdfjs-dist')
  if (pdfjs.GlobalWorkerOptions) {
    pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs'
  }

  const ab = await file.arrayBuffer()
  throwIfAborted(signal)
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(ab),
    wasmUrl: `${origin}/pdfjs/wasm/`,
    cMapUrl: `${origin}/pdfjs/cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${origin}/pdfjs/standard_fonts/`,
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
      throw new Error(`"${file.name}" is password-protected. Unlock the PDF first and upload again.`)
    }
    throw new Error(`Could not read "${file.name}". The PDF may be corrupted or unsupported.`)
  }

  const pages: BrowserExtractedPageArtifact[] = []
  try {
    for (let pageNum = 1; pageNum <= doc.numPages; pageNum += 1) {
      throwIfAborted(signal)
      const basePct = Math.round(((fileIdx + (pageNum - 1) / Math.max(1, doc.numPages)) / totalFiles) * 78) + 5
      onProgress?.({
        stage: 'extracting',
        fileIndex: fileIdx,
        totalFiles,
        fileName: file.name,
        pageNumber: pageNum,
        totalPages: doc.numPages,
        percent: Math.min(82, basePct),
        message: `Reading ${file.name} — page ${pageNum} of ${doc.numPages}`,
      })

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

        const totalChars = items.reduce((s, i) => s + i.text.trim().length, 0)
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
          // Keep UI responsive on 50-100+ page text PDFs
          if (pageNum % 6 === 0) {
            await new Promise((r) => setTimeout(r, 0))
          }
        } else {
          onProgress?.({
            stage: 'ocr',
            fileIndex: fileIdx,
            totalFiles,
            fileName: file.name,
            pageNumber: pageNum,
            totalPages: doc.numPages,
            percent: Math.min(82, basePct),
            message: `Running OCR on scanned page ${pageNum} of ${doc.numPages} (${file.name})`,
          })
          const dpiScale = viewport.width < 850 ? 2.15 : 1.65
          const renderViewport = page.getViewport({ scale: dpiScale })
          const canvas = document.createElement('canvas')
          canvas.width = Math.ceil(renderViewport.width)
          canvas.height = Math.ceil(renderViewport.height)
          const ctx = canvas.getContext('2d')!
          ctx.fillStyle = '#FFFFFF'
          ctx.fillRect(0, 0, canvas.width, canvas.height)
          await page.render({ canvasContext: ctx, viewport: renderViewport, canvas }).promise
          try {
            const ocr = await runAdaptiveCanvasOcr(canvas, true, signal, (msg) =>
              onProgress?.({
                stage: 'ocr',
                fileIndex: fileIdx,
                totalFiles,
                fileName: file.name,
                pageNumber: pageNum,
                totalPages: doc.numPages,
                percent: Math.min(82, basePct),
                message: msg,
              }),
            )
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
          } finally {
            releaseCanvas(canvas)
          }
        }
      } finally {
        if (typeof (page as { cleanup?: () => void }).cleanup === 'function') {
          (page as { cleanup: () => void }).cleanup()
        }
      }
    }
  } finally {
    const destroyDoc = (doc as unknown as { destroy?: () => Promise<void> }).destroy
    if (typeof destroyDoc === 'function') {
      await destroyDoc.call(doc).catch(() => {})
    } else if (typeof loadingTask.destroy === 'function') {
      await loadingTask.destroy().catch(() => {})
    }
  }

  const totalAlnum = pages.reduce((sum, p) => sum + p.fullText.replace(/[^A-Za-z0-9]/g, '').length, 0)
  if (totalAlnum < 12 && pages.length > 0 && file.size <= 4 * 1024 * 1024) {
    throw new Error('BROWSER_EMPTY_PDF_SCAN')
  }

  return {
    name: file.name,
    fileType: 'PDF',
    size: file.size,
    pages,
  }
}

async function extractImageFileInBrowser(
  file: File,
  fileIdx: number,
  totalFiles: number,
  signal?: AbortSignal,
  onProgress?: (e: ExtractionProgressEvent) => void,
): Promise<BrowserPreExtractedFile> {
  const basePct = Math.round((fileIdx / totalFiles) * 78) + 8
  onProgress?.({
    stage: 'ocr',
    fileIndex: fileIdx,
    totalFiles,
    fileName: file.name,
    pageNumber: 1,
    totalPages: 1,
    percent: Math.min(82, basePct),
    message: `Enhancing & reading ${file.name}...`,
  })

  const canvas = await decodeFileToCanvas(file, 1750, 2250)
  try {
    const ocr = await runAdaptiveCanvasOcr(canvas, false, signal, (msg) =>
      onProgress?.({
        stage: 'ocr',
        fileIndex: fileIdx,
        totalFiles,
        fileName: file.name,
        pageNumber: 1,
        totalPages: 1,
        percent: Math.min(82, basePct),
        message: msg,
      }),
    )
    const textLines = ocr.items.length > 0 ? buildVisualLines(ocr.items) : linesFromRawText(ocr.rawText)
    const tables = ocr.items.length > 0 ? extractStructuredTablesFromPage(ocr.items, 1) : []
    return {
      name: file.name,
      fileType: 'IMAGE',
      size: file.size,
      pages: [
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
      ],
    }
  } finally {
    releaseCanvas(canvas)
  }
}

export async function extractFilesInBrowserHybrid(
  files: File[],
  options: {
    signal?: AbortSignal
    onProgress?: (e: ExtractionProgressEvent) => void
  } = {},
): Promise<{
  preExtractedFiles: BrowserPreExtractedFile[]
  unhandledFiles: File[]
}> {
  const preExtractedFiles: BrowserPreExtractedFile[] = []
  const unhandledFiles: File[] = []

  try {
    for (let i = 0; i < files.length; i += 1) {
      throwIfAborted(options.signal)
      const f = files[i]
      const kind = detectBrowserFileKind(f)
      if (kind === 'PDF') {
        const res = await extractPdfFileInBrowser(f, i, files.length, options.signal, options.onProgress)
        preExtractedFiles.push(res)
      } else if (kind === 'IMAGE') {
        const res = await extractImageFileInBrowser(f, i, files.length, options.signal, options.onProgress)
        preExtractedFiles.push(res)
      } else {
        unhandledFiles.push(f)
      }
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      await terminateBrowserOcrWorker()
    }
    throw err
  }

  return { preExtractedFiles, unhandledFiles }
}
