import { renderAsync } from 'docx-preview'
import html2canvas from 'html2canvas'
import { jsPDF } from 'jspdf'

const A4_MM_W = 210
const A4_MM_H = 297
/** Capture scale — keep in sync with sliceHeight calc. */
const CAPTURE_SCALE = 2

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  // Revoke after the browser has a chance to start the download.
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

/** Direct DOCX download (filled Word). */
export function downloadDocxBlob(docxBlob: Blob, filename: string): void {
  const name = filename.toLowerCase().endsWith('.docx')
    ? filename
    : `${filename.replace(/\.pdf$/i, '')}.docx`
  triggerBlobDownload(docxBlob, name)
}

function pageElements(host: HTMLElement): HTMLElement[] {
  const pages = [...host.querySelectorAll<HTMLElement>('section.docx-pdf-preview, section.docx')]
  if (pages.length > 0) return pages
  const legacy = [...host.querySelectorAll<HTMLElement>('.docx')].filter(
    (el) => el.tagName === 'SECTION' || el.classList.contains('docx-pdf-preview'),
  )
  if (legacy.length > 0) return legacy
  // Fallback: whole host when docx-preview did not split pages.
  return host.innerText.trim() ? [host] : []
}

async function waitForPaint(): Promise<void> {
  try {
    if (document.fonts?.ready) await document.fonts.ready
  } catch {
    /* ignore */
  }
  await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())))
}

/** A4 portrait page height in CSS px for this rendered section. */
function a4PageHeightPx(pageEl: HTMLElement): number {
  const style = getComputedStyle(pageEl)
  const minH = parseFloat(style.minHeight)
  if (Number.isFinite(minH) && minH > 80) return minH
  const w = pageEl.clientWidth || 794
  return Math.round((w * A4_MM_H) / A4_MM_W)
}

/**
 * docx-preview often emits one tall <section> (no lastRenderedPageBreak in
 * programmatic DOCX). Slice the canvas into A4-tall tiles for multi-page PDF.
 */
function sliceCanvasToA4Pages(
  canvas: HTMLCanvasElement,
  pageHeightCssPx: number,
  scale: number,
): HTMLCanvasElement[] {
  const sliceH = Math.max(64, Math.round(pageHeightCssPx * scale))
  if (canvas.height <= sliceH * 1.08) return [canvas]

  const out: HTMLCanvasElement[] = []
  for (let y = 0; y < canvas.height; y += sliceH) {
    const h = Math.min(sliceH, canvas.height - y)
    if (h < 12) break
    const tile = document.createElement('canvas')
    tile.width = canvas.width
    tile.height = h
    const ctx = tile.getContext('2d')
    if (!ctx) continue
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, tile.width, tile.height)
    ctx.drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h)
    out.push(tile)
  }
  return out.length > 0 ? out : [canvas]
}

function hardenCloneForCapture(clonedDoc: Document): void {
  const clonedHost = clonedDoc.querySelector('[data-docx-pdf-host="1"]') as HTMLElement | null
  if (clonedHost) clonedHost.style.opacity = '1'

  const root = clonedHost ?? clonedDoc.body
  for (const sec of root.querySelectorAll('section')) {
    const s = sec as HTMLElement
    s.style.boxShadow = 'none'
    s.style.background = '#ffffff'
  }

  // Extra padding under any leftover paragraph borders (headers, etc.).
  const view = clonedDoc.defaultView
  if (!view) return
  for (const p of root.querySelectorAll('p')) {
    const el = p as HTMLElement
    const cs = view.getComputedStyle(el)
    const bw = parseFloat(cs.borderBottomWidth || '0')
    if (!(bw > 0) || cs.borderBottomStyle === 'none') continue
    const pb = parseFloat(cs.paddingBottom || '0')
    if (pb < bw + 8) el.style.paddingBottom = `${bw + 10}px`
  }
}

/**
 * DOCX blob → multi-page A4 portrait PDF.
 * Renders with docx-preview, then captures each `.docx` page (avoids blank PDFs from
 * off-screen html2canvas / single huge canvas limits). Tall continuous sections are
 * sliced into A4-height tiles so the PDF stays book (portrait) format.
 */
export async function downloadPdfFromDocxBlob(docxBlob: Blob, filename: string): Promise<void> {
  const host = document.createElement('div')
  host.setAttribute('data-docx-pdf-host', '1')
  // Must stay in the painted viewport: left:-NNpx / z-index:-1 often yields blank canvases.
  host.style.cssText = [
    'position:fixed',
    'left:0',
    'top:0',
    'width:794px',
    'max-width:794px',
    'background:#ffffff',
    'color:#111111',
    'opacity:0.02',
    'pointer-events:none',
    'z-index:2147483646',
    'overflow:visible',
  ].join(';')
  document.body.appendChild(host)

  try {
    await renderAsync(await docxBlob.arrayBuffer(), host, undefined, {
      className: 'docx-pdf-preview',
      inWrapper: true,
      ignoreWidth: false,
      ignoreHeight: false,
      breakPages: true,
      // Programmatic DOCX has no lastRenderedPageBreak; keep default ignore.
      // We slice tall sections into A4 tiles below instead.
      ignoreLastRenderedPageBreak: true,
    })
    await waitForPaint()

    const text = (host.innerText || '').replace(/\s+/g, ' ').trim()
    if (text.length < 40) {
      throw new Error(
        'PDF-превью договора пустое (docx-preview). Обновите страницу Ctrl+F5 и повторите выпуск; также скачивается Word (.docx).',
      )
    }

    const pages = pageElements(host)
    if (pages.length === 0) {
      throw new Error('Не удалось отрисовать страницы договора для PDF')
    }

    const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' })
    const pageW = pdf.internal.pageSize.getWidth()
    const pageH = pdf.internal.pageSize.getHeight()
    const margin = 8
    const usableW = pageW - margin * 2
    const usableH = pageH - margin * 2

    let pdfPageIndex = 0

    for (const el of pages) {
      el.style.background = '#ffffff'
      const pageHpx = a4PageHeightPx(el)
      const canvas = await html2canvas(el, {
        scale: CAPTURE_SCALE,
        useCORS: true,
        logging: false,
        backgroundColor: '#ffffff',
        // Parent host uses low opacity; force opaque clone for capture.
        onclone: (doc) => hardenCloneForCapture(doc),
      })
      const imgW = canvas.width
      const imgH = canvas.height
      if (imgW < 8 || imgH < 8) {
        throw new Error('Пустой кадр страницы PDF — попробуйте снова или откройте скачанный .docx')
      }

      const tiles = sliceCanvasToA4Pages(canvas, pageHpx, CAPTURE_SCALE)
      for (const tile of tiles) {
        const tw = tile.width
        const th = tile.height
        // Fit into printable A4 portrait area (prefer readable width).
        const fit = Math.min(usableW / tw, usableH / th)
        const drawW = tw * fit
        const drawH = th * fit
        const img = tile.toDataURL('image/jpeg', 0.95)

        if (pdfPageIndex > 0) pdf.addPage('a4', 'portrait')
        pdf.addImage(img, 'JPEG', margin, margin, drawW, drawH, undefined, 'FAST')
        pdfPageIndex += 1
      }
    }

    if (pdfPageIndex === 0) {
      throw new Error('PDF договора не содержит страниц')
    }

    const pdfName = filename.replace(/\.docx$/i, '.pdf')
    pdf.save(pdfName)
  } finally {
    host.remove()
  }
}
