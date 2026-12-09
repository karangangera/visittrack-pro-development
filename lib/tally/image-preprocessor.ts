import type { Canvas } from '@napi-rs/canvas'
import {
  detectPaperBoundsFromProbe,
  estimateSkewDegreesFromProbe,
  isYellowDominantPaper,
  preprocessRgbaInPlace,
  type PreprocessMode,
} from '@/lib/tally/pixel-ops'

export type PreprocessedVariant = {
  label: PreprocessMode | 'smooth'
  pngBuffer: Buffer
  rotationDeg: number
  deskewDeg: number
  cropApplied: boolean
  width: number
  height: number
}

export async function decodeToBaseCanvas(
  imageBuffer: Buffer,
  targetMinWidth = 1750,
  targetMaxWidth = 2250,
): Promise<Canvas> {
  const { createCanvas, loadImage } = await import('@napi-rs/canvas')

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
    const tmp = createCanvas(srcW, srcH)
    const tctx = tmp.getContext('2d')
    const imgData = tctx.createImageData(srcW, srcH)
    imgData.data.set(rgba)
    tctx.putImageData(imgData, 0, 0)

    const scale = srcW < targetMinWidth ? Math.min(3.2, targetMinWidth / srcW) : srcW > targetMaxWidth ? targetMaxWidth / srcW : 1
    const outW = Math.max(1, Math.round(srcW * scale))
    const outH = Math.max(1, Math.round(srcH * scale))
    const out = createCanvas(outW, outH)
    const octx = out.getContext('2d')
    octx.fillStyle = '#FFFFFF'
    octx.fillRect(0, 0, outW, outH)
    octx.imageSmoothingEnabled = true
    octx.drawImage(tmp, 0, 0, outW, outH)
    return out
  }

  let img
  try {
    img = await loadImage(imageBuffer)
  } catch {
    throw new Error('Could not decode image. Verify it is a valid JPG, PNG, WEBP, BMP, TIFF, or AVIF file.')
  }

  const srcW = Math.max(1, img.width)
  const srcH = Math.max(1, img.height)
  const scale = srcW < targetMinWidth ? Math.min(3.2, targetMinWidth / srcW) : srcW > targetMaxWidth ? targetMaxWidth / srcW : 1
  const outW = Math.max(1, Math.round(srcW * scale))
  const outH = Math.max(1, Math.round(srcH * scale))

  const canvas = createCanvas(outW, outH)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, outW, outH)
  ctx.imageSmoothingEnabled = true
  ctx.drawImage(img, 0, 0, outW, outH)
  return canvas
}

export async function rotateCanvasDegrees(src: Canvas, deg: number): Promise<Canvas> {
  if (Math.abs(deg) < 0.1) return src
  const { createCanvas } = await import('@napi-rs/canvas')
  const swap = Math.abs(deg) === 90 || Math.abs(deg) === 270
  const outW = swap ? src.height : src.width
  const outH = swap ? src.width : src.height
  const out = createCanvas(outW, outH)
  const ctx = out.getContext('2d')
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, outW, outH)
  ctx.translate(outW / 2, outH / 2)
  ctx.rotate((deg * Math.PI) / 180)
  ctx.drawImage(src, -src.width / 2, -src.height / 2)
  return out
}

export async function prepareNormalizedCanvas(
  imageBuffer: Buffer,
  baseRotationDeg: 0 | 90 | 180 | 270 = 0,
  skipCropAndSkew = false,
): Promise<{
  canvas: Canvas
  cropApplied: boolean
  deskewDeg: number
  isYellowPaper: boolean
}> {
  const { createCanvas } = await import('@napi-rs/canvas')
  let canvas = await decodeToBaseCanvas(imageBuffer, 1750, 2250)
  if (baseRotationDeg !== 0) {
    canvas = await rotateCanvasDegrees(canvas, baseRotationDeg)
  }

  let cropApplied = false
  let deskewDeg = 0

  if (!skipCropAndSkew) {
    const probeW = 144
    const probeH = Math.max(1, Math.round((canvas.height / canvas.width) * probeW))
    const probe = createCanvas(probeW, probeH)
    probe.getContext('2d').drawImage(canvas, 0, 0, probeW, probeH)
    const bounds = detectPaperBoundsFromProbe(
      probe.getContext('2d').getImageData(0, 0, probeW, probeH).data,
      probeW,
      probeH,
      canvas.width,
      canvas.height,
    )
    if (bounds.cropped) {
      const cropped = createCanvas(bounds.w, bounds.h)
      cropped.getContext('2d').drawImage(canvas, bounds.x, bounds.y, bounds.w, bounds.h, 0, 0, bounds.w, bounds.h)
      canvas = cropped
      cropApplied = true
    }

    const skewW = 240
    const skewH = Math.max(1, Math.round((canvas.height / canvas.width) * skewW))
    const skewProbe = createCanvas(skewW, skewH)
    skewProbe.getContext('2d').drawImage(canvas, 0, 0, skewW, skewH)
    deskewDeg = estimateSkewDegreesFromProbe(
      skewProbe.getContext('2d').getImageData(0, 0, skewW, skewH).data,
      skewW,
      skewH,
    )
    if (deskewDeg !== 0) {
      canvas = await rotateCanvasDegrees(canvas, deskewDeg)
    }
  }

  const colorProbe = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data
  const yellow = isYellowDominantPaper(colorProbe, canvas.width, canvas.height)
  return { canvas, cropApplied, deskewDeg, isYellowPaper: yellow }
}

export async function renderVariantPng(
  src: Canvas,
  mode: PreprocessMode | 'smooth',
): Promise<Buffer> {
  if (mode === 'smooth') {
    return src.toBuffer('image/png')
  }
  const { createCanvas } = await import('@napi-rs/canvas')
  const w = src.width
  const h = src.height
  const out = createCanvas(w, h)
  const octx = out.getContext('2d')
  octx.drawImage(src, 0, 0)
  const imgData = octx.getImageData(0, 0, w, h)
  preprocessRgbaInPlace(imgData.data, w, h, mode)
  octx.putImageData(imgData, 0, 0)
  return out.toBuffer('image/png')
}

export async function cropAndZoomCanvasRegion(
  src: Canvas,
  normRect: { x: number; y: number; w: number; h: number },
  zoomFactor = 1.35,
  mode: PreprocessMode | 'smooth' = 'balanced',
): Promise<Buffer | null> {
  const { createCanvas } = await import('@napi-rs/canvas')
  const sx = Math.max(0, Math.round(normRect.x * src.width))
  const sy = Math.max(0, Math.round(normRect.y * src.height))
  const sw = Math.max(0, Math.min(src.width - sx, Math.round(normRect.w * src.width)))
  const sh = Math.max(0, Math.min(src.height - sy, Math.round(normRect.h * src.height)))
  if (sw < 40 || sh < 40) return null

  const cappedScale = Math.min(zoomFactor, 1650 / Math.max(1, sw))
  const ow = Math.max(48, Math.round(sw * cappedScale))
  const oh = Math.max(48, Math.round(sh * cappedScale))
  const ratio = Math.max(ow / oh, oh / ow)
  if (ratio > 14) return null

  const c = createCanvas(ow, oh)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, ow, oh)
  ctx.imageSmoothingEnabled = true
  ctx.drawImage(src, sx, sy, sw, sh, 0, 0, ow, oh)
  if (mode === 'smooth') return c.toBuffer('image/png')
  const imgData = ctx.getImageData(0, 0, ow, oh)
  preprocessRgbaInPlace(imgData.data, ow, oh, mode)
  ctx.putImageData(imgData, 0, 0)
  return c.toBuffer('image/png')
}
