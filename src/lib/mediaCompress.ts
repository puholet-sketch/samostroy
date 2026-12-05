/**
 * Client-side media prep before IndexedDB / API upload.
 * Images: canvas resize + JPEG quality ladder. Video: size gate (no ffmpeg.wasm).
 */

import { attachmentKind, formatBytes } from './mediaStore'

/** Soft target after compress (reports / tasks). */
export const IMAGE_TARGET_BYTES = 700 * 1024
/** Longest side after resize. */
export const IMAGE_COMPRESS_MAX_SIDE = 1600
/** Hard reject for a single video (reports share a 5 MB total budget). */
export const MAX_VIDEO_UPLOAD_BYTES = 4 * 1024 * 1024
/** Skip work if already small enough. */
export const IMAGE_COMPRESS_SKIP_BELOW = 350 * 1024

export type PreparedMedia = {
  file: File
  originalBytes: number
  finalBytes: number
  compressed: boolean
  /** Short UX line, e.g. «сжато 2.1 МБ → 480 КБ» */
  summary?: string
}

function toJpegName(name: string): string {
  const base = name.replace(/\.[^.]+$/, '') || 'photo'
  return `${base}.jpg`
}

async function canvasToJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((b) => resolve(b), 'image/jpeg', quality)
  })
}

async function compressImageFile(
  file: File,
  opts: { maxSide: number; targetBytes: number },
): Promise<PreparedMedia> {
  const originalBytes = file.size
  if (originalBytes <= IMAGE_COMPRESS_SKIP_BELOW) {
    return { file, originalBytes, finalBytes: originalBytes, compressed: false }
  }

  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    return { file, originalBytes, finalBytes: originalBytes, compressed: false }
  }

  const scale = Math.min(1, opts.maxSide / Math.max(bitmap.width, bitmap.height))
  const w = Math.max(1, Math.round(bitmap.width * scale))
  const h = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    bitmap.close()
    return { file, originalBytes, finalBytes: originalBytes, compressed: false }
  }
  ctx.drawImage(bitmap, 0, 0, w, h)
  bitmap.close()

  let best: Blob | null = null
  for (const q of [0.82, 0.7, 0.58, 0.45]) {
    const blob = await canvasToJpeg(canvas, q)
    if (!blob) continue
    best = blob
    if (blob.size <= opts.targetBytes) break
  }

  if (!best || best.size >= originalBytes * 0.95) {
    return { file, originalBytes, finalBytes: originalBytes, compressed: false }
  }

  const out = new File([best], toJpegName(file.name), {
    type: 'image/jpeg',
    lastModified: Date.now(),
  })
  return {
    file: out,
    originalBytes,
    finalBytes: out.size,
    compressed: true,
    summary: `сжато ${formatBytes(originalBytes)} → ${formatBytes(out.size)}`,
  }
}

/**
 * Prepare a photo/video for upload. Throws with a clear Russian message on hard reject.
 */
export async function prepareMediaUpload(
  file: File,
  opts?: {
    targetBytes?: number
    maxSide?: number
    maxVideoBytes?: number
    /** After compress, still reject if over this (optional hard cap). */
    maxBytes?: number
  },
): Promise<PreparedMedia> {
  const kind = attachmentKind(file.type || '')
  if (kind === 'file') {
    throw new Error(`«${file.name}» — нужны фото или видео`)
  }

  if (kind === 'video') {
    const maxVideo = opts?.maxVideoBytes ?? MAX_VIDEO_UPLOAD_BYTES
    if (file.size > maxVideo) {
      throw new Error(
        `Видео «${file.name}» (${formatBytes(file.size)}) больше лимита ${formatBytes(maxVideo)}. Сожмите на телефоне или пришлите короткое видео / фото.`,
      )
    }
    return {
      file,
      originalBytes: file.size,
      finalBytes: file.size,
      compressed: false,
    }
  }

  const prepared = await compressImageFile(file, {
    maxSide: opts?.maxSide ?? IMAGE_COMPRESS_MAX_SIDE,
    targetBytes: opts?.targetBytes ?? IMAGE_TARGET_BYTES,
  })

  const maxBytes = opts?.maxBytes
  if (maxBytes != null && prepared.finalBytes > maxBytes) {
    throw new Error(
      `«${file.name}» после сжатия ${formatBytes(prepared.finalBytes)} — лимит ${formatBytes(maxBytes)}`,
    )
  }

  return prepared
}

export function formatCompressNote(items: PreparedMedia[]): string {
  const compressed = items.filter((i) => i.compressed)
  if (!compressed.length) return ''
  if (compressed.length === 1 && compressed[0].summary) return compressed[0].summary
  const before = compressed.reduce((s, i) => s + i.originalBytes, 0)
  const after = compressed.reduce((s, i) => s + i.finalBytes, 0)
  return `сжато ${compressed.length} фото: ${formatBytes(before)} → ${formatBytes(after)}`
}
