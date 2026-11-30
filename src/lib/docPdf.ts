import { renderAsync } from 'docx-preview'
import html2canvas from 'html2canvas'
import { jsPDF } from 'jspdf'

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
  const pages = [...host.querySelectorAll<HTMLElement>('.docx')]
  if (pages.length > 0) return pages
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

/**
 * DOCX blob → multi-page A4 PDF.
 * Renders with docx-preview, then captures each `.docx` page (avoids blank PDFs from
 * off-screen html2canvas / single huge canvas limits).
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

    for (let i = 0; i < pages.length; i++) {
      const el = pages[i]
      el.style.background = '#ffffff'
      const canvas = await html2canvas(el, {
        scale: 2,
        useCORS: true,
        logging: false,
        backgroundColor: '#ffffff',
        // Parent host uses low opacity; force opaque clone for capture.
        onclone: (doc) => {
          const clonedHost = doc.querySelector('[data-docx-pdf-host="1"]') as HTMLElement | null
          if (clonedHost) clonedHost.style.opacity = '1'
        },
      })
      const imgW = canvas.width
      const imgH = canvas.height
      if (imgW < 8 || imgH < 8) {
        throw new Error('Пустой кадр страницы PDF — попробуйте снова или откройте скачанный .docx')
      }

      // Fit canvas aspect into printable A4 area (mm).
      const fit = Math.min(usableW / imgW, usableH / imgH)
      const drawW = imgW * fit
      const drawH = imgH * fit
      const img = canvas.toDataURL('image/jpeg', 0.95)

      if (i > 0) pdf.addPage()
      pdf.addImage(img, 'JPEG', margin, margin, drawW, drawH, undefined, 'FAST')
    }

    const pdfName = filename.replace(/\.docx$/i, '.pdf')
    pdf.save(pdfName)
  } finally {
    host.remove()
  }
}
