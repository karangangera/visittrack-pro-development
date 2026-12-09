import os from 'node:os'
import path from 'node:path'
import {
  cropAndZoomCanvasRegion,
  prepareNormalizedCanvas,
  renderVariantPng,
} from '@/lib/tally/image-preprocessor'
import type { PositionedItem } from '@/lib/tally/table-reconstructor'

type TesseractWorker = Awaited<ReturnType<(typeof import('tesseract.js'))['createWorker']>>

let sharedWorker: TesseractWorker | null = null
let workerInitPromise: Promise<TesseractWorker> | null = null
let workerQueue: Promise<unknown> = Promise.resolve()
let idleTimer: ReturnType<typeof setTimeout> | null = null

function clearIdleTimer() {
  if (idleTimer) {
    clearTimeout(idleTimer)
    idleTimer = null
  }
}

function scheduleIdleWorkerCleanup() {
  clearIdleTimer()
  idleTimer = setTimeout(async () => {
    const w = sharedWorker
    sharedWorker = null
    workerInitPromise = null
    if (w) {
      await w.terminate().catch(() => {})
    }
  }, 45_000)
  if (typeof idleTimer.unref === 'function') idleTimer.unref()
}

async function getSharedOcrWorker(): Promise<TesseractWorker> {
  clearIdleTimer()
  if (sharedWorker) return sharedWorker
  if (!workerInitPromise) {
    workerInitPromise = (async () => {
      const { createWorker } = await import('tesseract.js')
      const w = await createWorker('eng', 1, {
        cachePath: path.join(os.tmpdir(), 'visittrack-ocr-models'),
        logger: () => {},
        errorHandler: () => {},
      })
      sharedWorker = w
      return w
    })().catch((err) => {
      workerInitPromise = null
      throw err
    })
  }
  return workerInitPromise
}

/**
 * Serializes OCR work on a single reusable Tesseract WASM worker to eliminate
 * repeated 5MB model reloads and multi-worker memory spikes.
 */
export async function withSharedOcrWorker<T>(fn: (worker: TesseractWorker) => Promise<T>): Promise<T> {
  const prev = workerQueue
  let release!: () => void
  workerQueue = new Promise<void>((res) => {
    release = res
  })
  await prev
  try {
    const worker = await getSharedOcrWorker()
    return await fn(worker)
  } finally {
    scheduleIdleWorkerCleanup()
    release()
  }
}

export type OcrPassResult = {
  items: PositionedItem[]
  rawText: string
  avgConfidence: number
  validWordCount: number
}

export async function runWorkerOcrPass(worker: TesseractWorker, pngBuffer: Buffer): Promise<OcrPassResult> {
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
      if (/[A-Za-z0-9]{2,}/.test(text)) alphaNumWords += 1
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

const ACCOUNTING_KEYWORDS_RE =
  /\b(?:invoice|bill|total|amount|date|gst|gstin|challan|statement|receipt|payment|ledger|balance|qty|quantity|rate|price|labour|tax)\b/i

function scoreOcrRun(r: { avgConfidence: number; validWordCount: number; rawText: string }): number {
  const hasKeywords = ACCOUNTING_KEYWORDS_RE.test(r.rawText) ? 14 : 0
  return r.validWordCount * 1.8 + r.avgConfidence * 0.75 + hasKeywords
}

/**
 * Adaptive high-speed OCR for images & scanned PDFs:
 * - Crisp printed/digital docs complete in 1 pass (~1s) with early exit.
 * - Yellow paper invoices automatically run yellow-channel neutralization first.
 * - Handwritten/noisy photos run targeted ink-boost & bounded zone crops without exceeding timeouts.
 */
export async function ocrBufferAdaptive(
  imageBuffer: Buffer,
  options: { isScannedPdf?: boolean; worker?: TesseractWorker } = {},
): Promise<{
  items: PositionedItem[]
  rawText: string
  supplementalText: string
  avgConfidence: number
  rotationDeg: number
}> {
  const execute = async (worker: TesseractWorker) => {
    const isScannedPdf = Boolean(options.isScannedPdf)
    if (isScannedPdf) {
      const { canvas } = await prepareNormalizedCanvas(imageBuffer, 0, true)
      const smoothPng = await renderVariantPng(canvas, 'smooth')
      let best = await runWorkerOcrPass(worker, smoothPng)
      if (best.avgConfidence < 76 || best.validWordCount < 25) {
        const balancedPng = await renderVariantPng(canvas, 'balanced')
        const cand = await runWorkerOcrPass(worker, balancedPng)
        if (scoreOcrRun(cand) > scoreOcrRun(best)) best = cand
      }
      return {
        items: best.items,
        rawText: best.rawText,
        supplementalText: '',
        avgConfidence: Math.max(0, Math.min(100, Math.round(best.avgConfidence))),
        rotationDeg: 0,
      }
    }

    const prep = await prepareNormalizedCanvas(imageBuffer, 0, false)
    const extraTexts: string[] = []
    let bestDeg: 0 | 90 | 180 | 270 = 0

    // Pick optimal Pass 1 mode: yellow_clean on yellow carbon invoices, smooth on clean neutral docs
    const firstMode = prep.isYellowPaper ? 'yellow_clean' : 'smooth'
    const pass1Png = await renderVariantPng(prep.canvas, firstMode)
    let best = await runWorkerOcrPass(worker, pass1Png)
    extraTexts.push(best.rawText)

    // Fast path exit for clean digital invoices/screenshots/scans
    if (best.avgConfidence >= 82 && best.validWordCount >= 28 && ACCOUNTING_KEYWORDS_RE.test(best.rawText)) {
      return {
        items: best.items,
        rawText: best.rawText,
        supplementalText: extraTexts.join('\n'),
        avgConfidence: Math.max(0, Math.min(100, Math.round(best.avgConfidence))),
        rotationDeg: 0,
      }
    }

    // Pass 2: adaptive ink_boost (pen strokes & stamp wash) or balanced contrast
    const secondMode = prep.isYellowPaper ? 'balanced' : 'ink_boost'
    const pass2Png = await renderVariantPng(prep.canvas, secondMode)
    const pass2 = await runWorkerOcrPass(worker, pass2Png)
    extraTexts.push(pass2.rawText)
    if (scoreOcrRun(pass2) > scoreOcrRun(best)) best = pass2

    if (best.avgConfidence < 64 && !prep.isYellowPaper) {
      const pass3Png = await renderVariantPng(prep.canvas, 'grid_clean')
      const pass3 = await runWorkerOcrPass(worker, pass3Png)
      extraTexts.push(pass3.rawText)
      if (scoreOcrRun(pass3) > scoreOcrRun(best)) best = pass3
    }

    // Check coarse 90/270/180 rotation ONLY if upright passes clearly failed to read accounting text
    const hasKeywords = ACCOUNTING_KEYWORDS_RE.test(best.rawText)
    if ((!hasKeywords && best.avgConfidence < 72) || best.validWordCount < 22) {
      const rotations: Array<90 | 270 | 180> = [90, 270, 180]
      for (const deg of rotations) {
        const rotPrep = await prepareNormalizedCanvas(imageBuffer, deg, true)
        const rotPng = await renderVariantPng(rotPrep.canvas, 'balanced')
        const cand = await runWorkerOcrPass(worker, rotPng)
        if (scoreOcrRun(cand) > scoreOcrRun(best) + 12) {
          best = cand
          bestDeg = deg
          extraTexts.push(cand.rawText)
        }
        if (best.avgConfidence >= 72 && best.validWordCount >= 22) break
      }
    } else if (best.avgConfidence < 65 && best.validWordCount < 75) {
      // Only zoom header/summary zones when full-page OCR yielded sparse text
      const { PSM } = await import('tesseract.js')
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK })
      const zoneMode = prep.isYellowPaper ? 'yellow_clean' : 'balanced'
      const zones = [
        { x: 0.0, y: 0.0, w: 1.0, h: 0.34 },
        { x: 0.0, y: 0.58, w: 1.0, h: 0.36 },
      ]
      for (const z of zones) {
        try {
          const zPng = await cropAndZoomCanvasRegion(prep.canvas, z, 1.35, zoneMode)
          if (!zPng) continue
          const zRes = await worker.recognize(zPng)
          if (zRes.data.text?.trim()) extraTexts.push(zRes.data.text.trim())
        } catch {
          // ignore crop failure
        }
      }
      await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO })
    }

    return {
      items: best.items,
      rawText: best.rawText,
      supplementalText: extraTexts.filter(Boolean).join('\n'),
      avgConfidence: Math.max(0, Math.min(100, Math.round(best.avgConfidence))),
      rotationDeg: bestDeg,
    }
  }

  if (options.worker) {
    return execute(options.worker)
  }
  return withSharedOcrWorker(execute)
}
