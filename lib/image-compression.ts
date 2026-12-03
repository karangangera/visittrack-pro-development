import { createCanvas, loadImage } from '@napi-rs/canvas'

const DATA_URL_RE = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/i

export async function compressIncomingImageDataUrl(
  rawDataUrl: string,
  options: { maxDimension?: number; targetMaxBytes?: number; minDimension?: number } = {},
): Promise<{ dataUrl: string; byteSize: number; format: 'webp' | 'jpeg' }> {
  const maxDimension = options.maxDimension ?? 960
  const targetMaxBytes = options.targetMaxBytes ?? 78_000
  const minDimension = options.minDimension ?? 220

  const match = rawDataUrl.trim().match(DATA_URL_RE)
  if (!match) {
    throw new Error('Uploaded file must be a valid base64 image (PNG, JPG, WEBP, BMP, or AVIF).')
  }
  const inputBuffer = Buffer.from(match[2], 'base64')
  if (inputBuffer.length === 0 || inputBuffer.length > 8 * 1024 * 1024) {
    throw new Error('Raw image upload must be non-empty and under 8 MB.')
  }

  let img
  try {
    img = await loadImage(inputBuffer)
  } catch {
    throw new Error('Could not decode uploaded image. Ensure it is a valid PNG, JPG, WEBP, or BMP photo.')
  }

  const srcWidth = Math.max(1, img.width)
  const srcHeight = Math.max(1, img.height)

  let scale = Math.min(1, maxDimension / Math.max(srcWidth, srcHeight))
  let bestBuf: Buffer | null = null
  let bestFormat: 'webp' | 'jpeg' = 'webp'

  for (let step = 0; step < 5; step++) {
    const w = Math.max(1, Math.round(srcWidth * scale))
    const h = Math.max(1, Math.round(srcHeight * scale))
    const canvas = createCanvas(w, h)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#FFFFFF'
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(img, 0, 0, w, h)

    for (const quality of [76, 62, 48, 36]) {
      let encoded: Buffer
      let fmt: 'webp' | 'jpeg' = 'webp'
      try {
        encoded = await canvas.encode('webp', quality)
      } catch {
        fmt = 'jpeg'
        encoded = await canvas.encode('jpeg', quality)
      }

      if (!bestBuf || encoded.length < bestBuf.length) {
        bestBuf = encoded
        bestFormat = fmt
      }
      if (encoded.length <= targetMaxBytes) {
        return {
          dataUrl: `data:image/${fmt};base64,${encoded.toString('base64')}`,
          byteSize: encoded.length,
          format: fmt,
        }
      }

      // Check JPEG fallback at same quality if WebP wasn't small enough
      if (fmt === 'webp') {
        const jpegBuf = await canvas.encode('jpeg', quality)
        if (jpegBuf.length < bestBuf.length) {
          bestBuf = jpegBuf
          bestFormat = 'jpeg'
        }
        if (jpegBuf.length <= targetMaxBytes) {
          return {
            dataUrl: `data:image/jpeg;base64,${jpegBuf.toString('base64')}`,
            byteSize: jpegBuf.length,
            format: 'jpeg',
          }
        }
      }
    }

    if (Math.max(w, h) <= minDimension) break
    scale *= 0.78
  }

  const finalBuf = bestBuf ?? inputBuffer
  const finalFmt = bestBuf ? bestFormat : 'jpeg'
  return {
    dataUrl: `data:image/${finalFmt};base64,${finalBuf.toString('base64')}`,
    byteSize: finalBuf.length,
    format: finalFmt,
  }
}
