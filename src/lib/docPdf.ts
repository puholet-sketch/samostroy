import { renderAsync } from 'docx-preview'
import { toCanvas } from 'html-to-image'
import { jsPDF } from 'jspdf'

const A4_MM_W = 210
const A4_MM_H = 297
/** Capture scale — keep in sync with page height calc. */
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
 * Live-DOM prep before rasterize.
 * Strip text-decoration (mid-glyph strike), shadows, and force opaque white chrome.
 */
function prepareDomForCapture(root: HTMLElement): void {
  root.style.opacity = '1'
  root.style.background = '#ffffff'
  root.style.boxShadow = 'none'
  root.style.textShadow = 'none'
  root.style.setProperty('font-synthesis', 'none')

  for (const node of root.querySelectorAll<HTMLElement>('*')) {
    node.style.boxShadow = 'none'
    node.style.textShadow = 'none'
    node.style.textDecoration = 'none'
    node.style.textDecorationLine = 'none'
    node.style.setProperty('-webkit-text-stroke', '0')
    node.style.setProperty('font-synthesis', 'none')
  }

  for (const sec of root.querySelectorAll('section')) {
    const s = sec as HTMLElement
    s.style.boxShadow = 'none'
    s.style.background = '#ffffff'
  }
}

function clonePageChrome(source: HTMLElement, tag: 'HEADER' | 'FOOTER'): HTMLElement | null {
  const el = source.querySelector(tag.toLowerCase())
  if (!el) return null
  return el.cloneNode(true) as HTMLElement
}

/**
 * docx-preview emits one tall <section> (header + article + footer).
 * Split article children into A4-tall page sections so we never canvas-slice
 * through table rows (thick black cut lines / half cells).
 */
function paginateTallSection(section: HTMLElement, pageHeightCssPx: number): HTMLElement[] {
  if (section.scrollHeight <= pageHeightCssPx * 1.08) return [section]

  const article = section.querySelector('article')
  if (!article || article.children.length === 0) return [section]

  const headerClone = clonePageChrome(section, 'HEADER')
  const footerClone = clonePageChrome(section, 'FOOTER')
  const headerH = (section.querySelector('header') as HTMLElement | null)?.offsetHeight ?? 0
  const footerH = (section.querySelector('footer') as HTMLElement | null)?.offsetHeight ?? 0
  const bodyBudget = Math.max(200, pageHeightCssPx - headerH - footerH - 8)

  const blocks = [...article.children] as HTMLElement[]
  const parent = section.parentElement
  if (!parent) return [section]

  const className = section.className
  const width = section.style.width || `${section.clientWidth}px`
  const pages: HTMLElement[] = []

  let pageSec: HTMLElement | null = null
  let pageArticle: HTMLElement | null = null
  let used = 0

  const startPage = () => {
    pageSec = document.createElement('section')
    pageSec.className = className
    pageSec.style.cssText = [
      `width:${width}`,
      `min-height:${pageHeightCssPx}px`,
      'background:#ffffff',
      'box-shadow:none',
      'overflow:hidden',
    ].join(';')
    if (headerClone) pageSec.appendChild(headerClone.cloneNode(true))
    pageArticle = document.createElement('article')
    pageSec.appendChild(pageArticle)
    if (footerClone) pageSec.appendChild(footerClone.cloneNode(true))
    parent.insertBefore(pageSec, section)
    pages.push(pageSec)
    used = 0
  }

  startPage()
  for (const block of blocks) {
    const h = Math.max(block.offsetHeight, 12)
    // Keep oversized blocks on their own page rather than canvas-slicing mid-table.
    if (used > 0 && used + h > bodyBudget) {
      startPage()
    }
    pageArticle!.appendChild(block)
    used += h
  }

  section.remove()
  return pages.length > 0 ? pages : [section]
}

/**
 * DOCX blob → multi-page A4 portrait PDF.
 * Renders with docx-preview, paginates tall sections in the DOM, then captures
 * each page via html-to-image (SVG foreignObject — avoids html2canvas
 * synthetic-bold / opacity double-draw and mid-glyph underline strike).
 */
export async function downloadPdfFromDocxBlob(docxBlob: Blob, filename: string): Promise<void> {
  const host = document.createElement('div')
  host.setAttribute('data-docx-pdf-host', '1')
  // Fully opaque in the painted viewport. White veil hides the flash from the user.
  host.style.cssText = [
    'position:fixed',
    'left:0',
    'top:0',
    'width:794px',
    'max-width:794px',
    'background:#ffffff',
    'color:#111111',
    'opacity:1',
    'pointer-events:none',
    'z-index:2147483645',
    'overflow:visible',
  ].join(';')

  const veil = document.createElement('div')
  veil.setAttribute('data-docx-pdf-veil', '1')
  veil.style.cssText = [
    'position:fixed',
    'inset:0',
    'background:#ffffff',
    'opacity:1',
    'pointer-events:none',
    'z-index:2147483646',
  ].join(';')

  document.body.appendChild(host)
  document.body.appendChild(veil)

  try {
    await renderAsync(await docxBlob.arrayBuffer(), host, undefined, {
      className: 'docx-pdf-preview',
      inWrapper: true,
      ignoreWidth: false,
      ignoreHeight: false,
      breakPages: true,
      ignoreLastRenderedPageBreak: true,
    })
    await waitForPaint()
    prepareDomForCapture(host)

    const text = (host.innerText || '').replace(/\s+/g, ' ').trim()
    if (text.length < 40) {
      throw new Error(
        'PDF-превью договора пустое (docx-preview). Обновите страницу Ctrl+F5 и повторите выпуск; также скачивается Word (.docx).',
      )
    }

    let pages = pageElements(host)
    if (pages.length === 0) {
      throw new Error('Не удалось отрисовать страницы договора для PDF')
    }

    // Expand tall continuous sections into real A4 page sections (block-aware).
    const expanded: HTMLElement[] = []
    for (const el of pages) {
      const pageHpx = a4PageHeightPx(el)
      expanded.push(...paginateTallSection(el, pageHpx))
    }
    pages = expanded
    await waitForPaint()
    prepareDomForCapture(host)

    const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' })
    const pageW = pdf.internal.pageSize.getWidth()
    const pageH = pdf.internal.pageSize.getHeight()
    const margin = 8
    const usableW = pageW - margin * 2
    const usableH = pageH - margin * 2

    let pdfPageIndex = 0

    for (const el of pages) {
      el.style.background = '#ffffff'
      el.style.opacity = '1'
      el.style.boxShadow = 'none'

      const canvas = await toCanvas(el, {
        pixelRatio: CAPTURE_SCALE,
        backgroundColor: '#ffffff',
        cacheBust: true,
        preferredFontFormat: 'woff2',
        style: {
          opacity: '1',
          backgroundColor: '#ffffff',
          boxShadow: 'none',
          textShadow: 'none',
        },
      })

      if (canvas.width < 8 || canvas.height < 8) {
        throw new Error('Пустой кадр страницы PDF — попробуйте снова или откройте скачанный .docx')
      }

      const tw = canvas.width
      const th = canvas.height
      const fit = Math.min(usableW / tw, usableH / th)
      const drawW = tw * fit
      const drawH = th * fit
      const img = canvas.toDataURL('image/png')

      if (pdfPageIndex > 0) pdf.addPage('a4', 'portrait')
      pdf.addImage(img, 'PNG', margin, margin, drawW, drawH, undefined, 'FAST')
      pdfPageIndex += 1
    }

    if (pdfPageIndex === 0) {
      throw new Error('PDF договора не содержит страниц')
    }

    const pdfName = filename.replace(/\.docx$/i, '.pdf')
    pdf.save(pdfName)
  } finally {
    veil.remove()
    host.remove()
  }
}
