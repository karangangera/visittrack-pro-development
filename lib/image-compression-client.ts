'use client'

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Could not read selected image file.'))
    img.src = src
  })
}

function estimateBase64Bytes(dataUrl: string): number {
  const idx = dataUrl.indexOf(',')
  if (idx === -1) return dataUrl.length
  return Math.round(((dataUrl.length - idx - 1) * 3) / 4)
}

export async function compressImageFileInBrowser(
  file: File,
  options: { maxDimension?: number; targetMaxBytes?: number } = {},
): Promise<{ dataUrl: string; byteSize: number }> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (PNG, JPG, JPEG, WEBP, BMP, or AVIF).')
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Source image must be under 10 MB.')
  }

  const maxDimension = options.maxDimension ?? 960
  const targetMaxBytes = options.targetMaxBytes ?? 75_000

  const objectUrl = URL.createObjectURL(file)
  try {
    const img = await loadImageElement(objectUrl)
    const srcW = Math.max(1, img.naturalWidth || img.width)
    const srcH = Math.max(1, img.naturalHeight || img.height)

    let scale = Math.min(1, maxDimension / Math.max(srcW, srcH))
    let bestDataUrl = ''
    let bestSize = Infinity

    for (let step = 0; step < 4; step++) {
      const w = Math.max(1, Math.round(srcW * scale))
      const h = Math.max(1, Math.round(srcH * scale))
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Browser canvas is unavailable.')
      ctx.fillStyle = '#FFFFFF'
      ctx.fillRect(0, 0, w, h)
      ctx.drawImage(img, 0, 0, w, h)

      const supportsWebp = canvas.toDataURL('image/webp', 0.8).startsWith('data:image/webp')
      const mimeType = supportsWebp ? 'image/webp' : 'image/jpeg'

      for (const quality of [0.76, 0.62, 0.48, 0.36]) {
        const candidate = canvas.toDataURL(mimeType, quality)
        const bytes = estimateBase64Bytes(candidate)
        if (bytes < bestSize) {
          bestSize = bytes
          bestDataUrl = candidate
        }
        if (bytes <= targetMaxBytes) {
          return { dataUrl: candidate, byteSize: bytes }
        }
      }
      scale *= 0.78
    }

    return { dataUrl: bestDataUrl, byteSize: bestSize }
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}
