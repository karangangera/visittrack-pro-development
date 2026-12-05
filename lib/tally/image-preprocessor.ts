import type { Canvas } from '@napi-rs/canvas'

export type PreprocessedVariant = {
  label: 'balanced' | 'ink_boost' | 'high_contrast' | 'grid_clean'
  pngBuffer: Buffer
  rotationDeg: number
  deskewDeg: number
  cropApplied: boolean
  width: number
  height: number
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v)
}

/**
 * Decodes TIFF / standard raster images into an RGBA Canvas upscaled cleanly to optimal OCR resolution (~2100px wide).
 */
export async function decodeToBaseCanvas(imageBuffer: Buffer, targetMinWidth = 2100): Promise<Canvas> {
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

    const scale = srcW < targetMinWidth ? Math.min(3.8, targetMinWidth / srcW) : srcW > 2800 ? 2800 / srcW : 1
    const outW = Math.round(srcW * scale)
    const outH = Math.round(srcH * scale)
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
  const scale = srcW < targetMinWidth ? Math.min(3.8, targetMinWidth / srcW) : srcW > 2800 ? 2800 / srcW : 1
  const outW = Math.round(srcW * scale)
  const outH = Math.round(srcH * scale)

  const canvas = createCanvas(outW, outH)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, outW, outH)
  ctx.imageSmoothingEnabled = true
  ctx.drawImage(img, 0, 0, outW, outH)
  return canvas
}

async function detectDocumentBounds(src: Canvas): Promise<{ x: number; y: number; w: number; h: number; cropped: boolean }> {
  const { createCanvas } = await import('@napi-rs/canvas')
  const probeW = 144
  const probeH = Math.max(1, Math.round((src.height / src.width) * probeW))
  const probe = createCanvas(probeW, probeH)
  const pctx = probe.getContext('2d')
  pctx.drawImage(src, 0, 0, probeW, probeH)
  const data = pctx.getImageData(0, 0, probeW, probeH).data

  const isPaperPixel = new Uint8Array(probeW * probeH)
  let paperTotal = 0
  for (let y = 0; y < probeH; y += 1) {
    for (let x = 0; x < probeW; x += 1) {
      const idx = (y * probeW + x) * 4
      const r = data[idx]
      const g = data[idx + 1]
      const b = data[idx + 2]
      const maxC = Math.max(r, g, b)
      const minC = Math.min(r, g, b)
      const lum = 0.299 * r + 0.587 * g + 0.114 * b
      const sat = maxC > 0 ? (maxC - minC) / maxC : 0
      const ok = lum >= 118 && sat <= 0.36
      isPaperPixel[y * probeW + x] = ok ? 1 : 0
      if (ok) paperTotal += 1
    }
  }

  if (paperTotal / (probeW * probeH) > 0.88 || paperTotal / (probeW * probeH) < 0.2) {
    return { x: 0, y: 0, w: src.width, h: src.height, cropped: false }
  }

  const rowPaperFrac = (y: number) => {
    let cnt = 0
    for (let x = 0; x < probeW; x += 1) cnt += isPaperPixel[y * probeW + x]
    return cnt / probeW
  }
  const colPaperFrac = (x: number, y0: number, y1: number) => {
    let cnt = 0
    for (let y = y0; y <= y1; y += 1) cnt += isPaperPixel[y * probeW + x]
    return cnt / Math.max(1, y1 - y0 + 1)
  }

  let top = 0
  while (top < probeH * 0.45 && rowPaperFrac(top) < 0.32) top += 1
  let bottom = probeH - 1
  while (bottom > probeH * 0.55 && rowPaperFrac(bottom) < 0.25) bottom -= 1
  let left = 0
  while (left < probeW * 0.35 && colPaperFrac(left, top, bottom) < 0.28) left += 1
  let right = probeW - 1
  while (right > probeW * 0.65 && colPaperFrac(right, top, bottom) < 0.25) right -= 1

  const boxWFrac = (right - left) / probeW
  const boxHFrac = (bottom - top) / probeH
  if (boxWFrac < 0.45 || boxHFrac < 0.4 || (boxWFrac > 0.94 && boxHFrac > 0.92)) {
    return { x: 0, y: 0, w: src.width, h: src.height, cropped: false }
  }

  const padX = Math.round(src.width * 0.015)
  const padY = Math.round(src.height * 0.015)
  const rx = Math.max(0, Math.round((left / probeW) * src.width) - padX)
  const ry = Math.max(0, Math.round((top / probeH) * src.height) - padY)
  const rw = Math.min(src.width - rx, Math.round(((right - left) / probeW) * src.width) + padX * 2)
  const rh = Math.min(src.height - ry, Math.round(((bottom - top) / probeH) * src.height) + padY * 2)

  return { x: rx, y: ry, w: rw, h: rh, cropped: true }
}

async function estimateFineSkewDeg(src: Canvas): Promise<number> {
  const { createCanvas } = await import('@napi-rs/canvas')
  const pw = 240
  const ph = Math.max(1, Math.round((src.height / src.width) * pw))
  const probe = createCanvas(pw, ph)
  probe.getContext('2d').drawImage(src, 0, 0, pw, ph)
  const data = probe.getContext('2d').getImageData(0, 0, pw, ph).data

  const edgePoints: Array<{ x: number; y: number }> = []
  for (let y = 2; y < ph - 2; y += 2) {
    for (let x = 2; x < pw - 2; x += 2) {
      const i = (y * pw + x) * 4
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
      if (lum < 145) edgePoints.push({ x: x - pw / 2, y: y - ph / 2 })
    }
  }
  if (edgePoints.length < 40) return 0

  let bestAngle = 0
  let bestScore = -1
  const halfH = ph / 2

  for (let deg = -5.5; deg <= 5.5; deg += 0.5) {
    const rad = (deg * Math.PI) / 180
    const sinA = Math.sin(rad)
    const cosA = Math.cos(rad)
    const hist = new Int32Array(ph)
    for (const pt of edgePoints) {
      const ry = Math.round(pt.x * sinA + pt.y * cosA + halfH)
      if (ry >= 0 && ry < ph) hist[ry] += 1
    }
    let variance = 0
    for (let y = 0; y < ph; y += 1) {
      variance += hist[y] * hist[y]
    }
    if (variance > bestScore) {
      bestScore = variance
      bestAngle = deg
    }
  }

  return Math.abs(bestAngle) >= 0.5 ? bestAngle : 0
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

/**
 * Unsharp mask + local shadow illumination normalization + optional table gridline suppression.
 * Gridline suppression detects continuous straight horizontal/vertical ruled borders
 * that otherwise cause OCR engines to inject "[", "]", "|" around table numbers.
 */
function processGrayscaleBuffer(
  src: Canvas,
  createCanvasFn: typeof import('@napi-rs/canvas').createCanvas,
  mode: 'balanced' | 'ink_boost' | 'high_contrast' | 'grid_clean',
): Buffer {
  const w = src.width
  const h = src.height
  const out = createCanvasFn(w, h)
  const octx = out.getContext('2d')
  octx.drawImage(src, 0, 0)
  const imgData = octx.getImageData(0, 0, w, h)
  const d = imgData.data
  const n = w * h

  const gray = new Float32Array(n)
  for (let i = 0, p = 0; p < n; i += 4, p += 1) {
    const r = d[i]
    const g = d[i + 1]
    const b = d[i + 2]
    if (mode === 'ink_boost') {
      const gbMean = (g + b) * 0.5
      const redExcess = r - gbMean
      const blueInkExcess = b - r * 0.9
      let v = 0.35 * r + 0.42 * g + 0.23 * b
      if (redExcess > 10 && r > 90) {
        // Wash out reddish/pink preprinted borders and stamp tints so blue/black pen & ink remain isolated
        v = Math.min(255, Math.max(v, r + redExcess * 1.35 + 24))
      } else if (blueInkExcess > 8 && b < 215) {
        v = Math.max(0, v - blueInkExcess * 1.4)
      }
      gray[p] = v
    } else {
      gray[p] = 0.299 * r + 0.587 * g + 0.114 * b
    }
  }

  // Local illumination paper estimation
  const cell = Math.max(24, Math.round(w / 42))
  const gw = Math.ceil(w / cell)
  const gh = Math.ceil(h / cell)
  const bg = new Float32Array(gw * gh)

  for (let gy = 0; gy < gh; gy += 1) {
    const y0 = gy * cell
    const y1 = Math.min(h, y0 + cell)
    for (let gx = 0; gx < gw; gx += 1) {
      const x0 = gx * cell
      const x1 = Math.min(w, x0 + cell)
      const samples: number[] = []
      const stepY = Math.max(1, Math.floor((y1 - y0) / 6))
      const stepX = Math.max(1, Math.floor((x1 - x0) / 6))
      for (let y = y0; y < y1; y += stepY) {
        for (let x = x0; x < x1; x += stepX) {
          samples.push(gray[y * w + x])
        }
      }
      samples.sort((a, b) => a - b)
      bg[gy * gw + gx] = Math.max(85, samples[Math.min(samples.length - 1, Math.floor(samples.length * 0.85))] ?? 235)
    }
  }

  const normArr = new Float32Array(n)
  for (let y = 0; y < h; y += 1) {
    const fy = Math.min(gh - 1, y / cell)
    const gy0 = Math.floor(fy)
    const gy1 = Math.min(gh - 1, gy0 + 1)
    const ty = fy - gy0
    for (let x = 0; x < w; x += 1) {
      const fx = Math.min(gw - 1, x / cell)
      const gx0 = Math.floor(fx)
      const gx1 = Math.min(gw - 1, gx0 + 1)
      const tx = fx - gx0
      const localWhite =
        (bg[gy0 * gw + gx0] * (1 - tx) + bg[gy0 * gw + gx1] * tx) * (1 - ty) +
        (bg[gy1 * gw + gx0] * (1 - tx) + bg[gy1 * gw + gx1] * tx) * ty
      normArr[y * w + x] = Math.min(255, (gray[y * w + x] / localWhite) * 255)
    }
  }

  // Mild 3x3 unsharp enhancement to recover thin dots/decimals (like "." in 36704.80 and 917.62)
  const sharpArr = new Float32Array(n)
  const sharpAmount = mode === 'balanced' ? 0.32 : 0.6
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const idx = y * w + x
      const center = normArr[idx]
      const neighbors = (normArr[idx - 1] + normArr[idx + 1] + normArr[idx - w] + normArr[idx + w]) * 0.25
      sharpArr[idx] = Math.max(0, Math.min(255, center + (center - neighbors) * sharpAmount))
    }
  }

  // Continuous straight table border suppression (horizontal >= 18% width, vertical >= 16% height)
  if (mode === 'grid_clean' || mode === 'ink_boost') {
    const darkThresh = 188
    const minHRun = Math.max(80, Math.round(w * 0.16))
    const minVRun = Math.max(80, Math.round(h * 0.14))
    const eraseMask = new Uint8Array(n)

    for (let y = 0; y < h; y += 1) {
      let runStart = -1
      for (let x = 0; x <= w; x += 1) {
        const isDark = x < w && sharpArr[y * w + x] < darkThresh
        if (isDark && runStart === -1) runStart = x
        if (!isDark && runStart !== -1) {
          if (x - runStart >= minHRun) {
            for (let k = runStart; k < x; k += 1) eraseMask[y * w + k] = 1
          }
          runStart = -1
        }
      }
    }

    for (let x = 0; x < w; x += 1) {
      let runStart = -1
      for (let y = 0; y <= h; y += 1) {
        const isDark = y < h && sharpArr[y * w + x] < darkThresh
        if (isDark && runStart === -1) runStart = y
        if (!isDark && runStart !== -1) {
          if (y - runStart >= minVRun) {
            for (let k = runStart; k < y; k += 1) eraseMask[k * w + x] = 1
          }
          runStart = -1
        }
      }
    }

    for (let p = 0; p < n; p += 1) {
      if (eraseMask[p]) sharpArr[p] = 248
    }
  }

  for (let p = 0, i = 0; p < n; p += 1, i += 4) {
    const val = sharpArr[p]
    let outV: number
    if (mode === 'high_contrast') {
      outV = val < 148 ? val * 0.25 : val > 208 ? 255 : ((val - 148) / 60) * 255
    } else if (mode === 'grid_clean' || mode === 'ink_boost') {
      outV = val < 138 ? val * 0.42 : val > 218 ? 255 : 58 + ((val - 138) / 80) * 197
    } else {
      outV = val < 105 ? val * 0.72 : val > 235 ? 255 : 75 + ((val - 105) / 130) * 180
    }
    const byte = clampByte(outV)
    d[i] = byte
    d[i + 1] = byte
    d[i + 2] = byte
    d[i + 3] = 255
  }

  octx.putImageData(imgData, 0, 0)
  return out.toBuffer('image/png')
}

export async function cropAndZoomCanvasRegion(
  src: Canvas,
  normRect: { x: number; y: number; w: number; h: number },
  zoomFactor = 1.6,
  mode: 'smooth' | 'balanced' | 'grid_clean' | 'ink_boost' = 'smooth',
): Promise<Buffer> {
  const { createCanvas } = await import('@napi-rs/canvas')
  const sx = Math.max(0, Math.round(normRect.x * src.width))
  const sy = Math.max(0, Math.round(normRect.y * src.height))
  const sw = Math.max(16, Math.min(src.width - sx, Math.round(normRect.w * src.width)))
  const sh = Math.max(16, Math.min(src.height - sy, Math.round(normRect.h * src.height)))
  const ow = Math.round(sw * zoomFactor)
  const oh = Math.round(sh * zoomFactor)
  const c = createCanvas(ow, oh)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, ow, oh)
  ctx.imageSmoothingEnabled = true
  ctx.drawImage(src, sx, sy, sw, sh, 0, 0, ow, oh)
  if (mode === 'smooth') {
    return c.toBuffer('image/png')
  }
  return processGrayscaleBuffer(c, createCanvas, mode)
}

export async function generatePreprocessedVariants(
  imageBuffer: Buffer,
  baseRotationDeg: 0 | 90 | 180 | 270 = 0,
): Promise<{
  canvas: Canvas
  primary: PreprocessedVariant
  gridClean: PreprocessedVariant
  inkBoost: PreprocessedVariant
  highContrast: PreprocessedVariant
}> {
  const { createCanvas } = await import('@napi-rs/canvas')
  let canvas = await decodeToBaseCanvas(imageBuffer, 2100)
  if (baseRotationDeg !== 0) {
    canvas = await rotateCanvasDegrees(canvas, baseRotationDeg)
  }

  const bounds = await detectDocumentBounds(canvas)
  if (bounds.cropped) {
    const cropped = createCanvas(bounds.w, bounds.h)
    cropped.getContext('2d').drawImage(canvas, bounds.x, bounds.y, bounds.w, bounds.h, 0, 0, bounds.w, bounds.h)
    canvas = cropped
  }

  const deskewDeg = await estimateFineSkewDeg(canvas)
  if (deskewDeg !== 0) {
    canvas = await rotateCanvasDegrees(canvas, deskewDeg)
  }

  const common = {
    rotationDeg: baseRotationDeg,
    deskewDeg,
    cropApplied: bounds.cropped,
    width: canvas.width,
    height: canvas.height,
  }

  return {
    canvas,
    primary: {
      ...common,
      label: 'balanced',
      pngBuffer: processGrayscaleBuffer(canvas, createCanvas, 'balanced'),
    },
    gridClean: {
      ...common,
      label: 'grid_clean',
      pngBuffer: processGrayscaleBuffer(canvas, createCanvas, 'grid_clean'),
    },
    inkBoost: {
      ...common,
      label: 'ink_boost',
      pngBuffer: processGrayscaleBuffer(canvas, createCanvas, 'ink_boost'),
    },
    highContrast: {
      ...common,
      label: 'high_contrast',
      pngBuffer: processGrayscaleBuffer(canvas, createCanvas, 'high_contrast'),
    },
  }
}
