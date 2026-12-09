export type PreprocessMode = 'balanced' | 'yellow_clean' | 'ink_boost' | 'grid_clean'

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v)
}

/**
 * Detects whether an image predominantly has colored/yellow invoice paper vs neutral white paper.
 */
export function isYellowDominantPaper(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number): boolean {
  let sampled = 0
  let yellowHits = 0
  const stepY = Math.max(1, Math.floor(h / 40))
  const stepX = Math.max(1, Math.floor(w / 40))
  for (let y = Math.floor(h * 0.15); y < Math.floor(h * 0.85); y += stepY) {
    for (let x = Math.floor(w * 0.15); x < Math.floor(w * 0.85); x += stepX) {
      const i = (y * w + x) * 4
      const r = rgba[i]
      const g = rgba[i + 1]
      const b = rgba[i + 2]
      sampled += 1
      if (r > 145 && g > 130 && r - b > 38 && Math.abs(r - g) < 55) {
        yellowHits += 1
      }
    }
  }
  return sampled > 0 && yellowHits / sampled >= 0.25
}

/**
 * Detects document page bounds from a downsampled RGBA probe canvas.
 * Supports white, cream, off-white, and yellow carbon-copy invoice paper while excluding dark desks/binders.
 */
export function detectPaperBoundsFromProbe(
  data: Uint8ClampedArray | Uint8Array,
  probeW: number,
  probeH: number,
  fullW: number,
  fullH: number,
): { x: number; y: number; w: number; h: number; cropped: boolean } {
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
      const isWarmPaper = r > 135 && g > 125 && r - b > 30 && Math.abs(r - g) < 60
      const ok = lum >= 115 && (sat <= 0.42 || isWarmPaper)
      isPaperPixel[y * probeW + x] = ok ? 1 : 0
      if (ok) paperTotal += 1
    }
  }

  const frac = paperTotal / (probeW * probeH)
  if (frac > 0.89 || frac < 0.18) {
    return { x: 0, y: 0, w: fullW, h: fullH, cropped: false }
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
  while (top < probeH * 0.5 && rowPaperFrac(top) < 0.34) top += 1
  let bottom = probeH - 1
  while (bottom > probeH * 0.55 && rowPaperFrac(bottom) < 0.28) bottom -= 1
  let left = 0
  while (left < probeW * 0.38 && colPaperFrac(left, top, bottom) < 0.3) left += 1
  let right = probeW - 1
  while (right > probeW * 0.62 && colPaperFrac(right, top, bottom) < 0.28) right -= 1

  const boxWFrac = (right - left) / probeW
  const boxHFrac = (bottom - top) / probeH
  if (boxWFrac < 0.42 || boxHFrac < 0.38 || (boxWFrac > 0.94 && boxHFrac > 0.92)) {
    return { x: 0, y: 0, w: fullW, h: fullH, cropped: false }
  }

  const padX = Math.round(fullW * 0.015)
  const padY = Math.round(fullH * 0.015)
  const rx = Math.max(0, Math.round((left / probeW) * fullW) - padX)
  const ry = Math.max(0, Math.round((top / probeH) * fullH) - padY)
  const rw = Math.min(fullW - rx, Math.round(((right - left) / probeW) * fullW) + padX * 2)
  const rh = Math.min(fullH - ry, Math.round(((bottom - top) / probeH) * fullH) + padY * 2)

  return { x: rx, y: ry, w: rw, h: rh, cropped: true }
}

/**
 * Projection-variance skew angle estimator (-5.5 to +5.5 deg) from probe RGBA buffer.
 */
export function estimateSkewDegreesFromProbe(
  data: Uint8ClampedArray | Uint8Array,
  pw: number,
  ph: number,
): number {
  const edgePoints: Array<{ x: number; y: number }> = []
  for (let y = 2; y < ph - 2; y += 2) {
    for (let x = 2; x < pw - 2; x += 2) {
      const i = (y * pw + x) * 4
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
      if (lum < 142) edgePoints.push({ x: x - pw / 2, y: y - ph / 2 })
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
    for (let k = 0; k < edgePoints.length; k += 1) {
      const pt = edgePoints[k]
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

/**
 * In-place RGBA illumination normalization, yellow-paper neutralization, pen ink enhancement,
 * mild unsharp sharpening (preserving decimal dots), and optional straight gridline suppression.
 */
export function preprocessRgbaInPlace(
  d: Uint8ClampedArray | Uint8Array,
  w: number,
  h: number,
  mode: PreprocessMode,
): void {
  const n = w * h
  const gray = new Float32Array(n)

  for (let i = 0, p = 0; p < n; i += 4, p += 1) {
    const r = d[i]
    const g = d[i + 1]
    const b = d[i + 2]
    if (mode === 'yellow_clean') {
      // Bright yellow paper has very high R & G and low B; dark printed ink has low R & G
      gray[p] = 0.52 * r + 0.44 * g + 0.04 * b
    } else if (mode === 'ink_boost') {
      const gbMean = (g + b) * 0.5
      const redExcess = r - gbMean
      const blueInkExcess = b - r * 0.9
      let v = 0.35 * r + 0.42 * g + 0.23 * b
      if (redExcess > 10 && r > 90) {
        v = Math.min(255, Math.max(v, r + redExcess * 1.35 + 24))
      } else if (blueInkExcess > 8 && b < 215) {
        v = Math.max(0, v - blueInkExcess * 1.4)
      }
      gray[p] = v
    } else {
      gray[p] = 0.299 * r + 0.587 * g + 0.114 * b
    }
  }

  const cell = Math.max(24, Math.round(w / 40))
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

  const sharpAmount = mode === 'balanced' || mode === 'yellow_clean' ? 0.36 : 0.62
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const idx = y * w + x
      const center = normArr[idx]
      const neighbors = (normArr[idx - 1] + normArr[idx + 1] + normArr[idx - w] + normArr[idx + w]) * 0.25
      gray[idx] = Math.max(0, Math.min(255, center + (center - neighbors) * sharpAmount))
    }
  }

  if (mode === 'grid_clean' || mode === 'ink_boost') {
    const darkThresh = 186
    const minHRun = Math.max(80, Math.round(w * 0.16))
    const minVRun = Math.max(80, Math.round(h * 0.14))
    const eraseMask = new Uint8Array(n)

    for (let y = 0; y < h; y += 1) {
      let runStart = -1
      for (let x = 0; x <= w; x += 1) {
        const isDark = x < w && gray[y * w + x] < darkThresh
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
        const isDark = y < h && gray[y * w + x] < darkThresh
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
      if (eraseMask[p]) gray[p] = 248
    }
  }

  for (let p = 0, i = 0; p < n; p += 1, i += 4) {
    const val = gray[p]
    let outV: number
    if (mode === 'yellow_clean') {
      // Preserve fine dot-matrix strokes on normalized yellow paper without harsh thresholding
      outV = val < 168 ? val * 0.42 : val > 228 ? 255 : 70 + ((val - 168) / 60) * 185
    } else if (mode === 'grid_clean' || mode === 'ink_boost') {
      outV = val < 138 ? val * 0.42 : val > 218 ? 255 : 58 + ((val - 138) / 80) * 197
    } else {
      outV = val < 108 ? val * 0.72 : val > 234 ? 255 : 72 + ((val - 108) / 126) * 183
    }
    const byte = clampByte(outV)
    d[i] = byte
    d[i + 1] = byte
    d[i + 2] = byte
    d[i + 3] = 255
  }
}
