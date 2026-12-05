/** Passport / registration scans: metadata in client card, binary in IDB (+ API disk). */

import { prepareMediaUpload } from './mediaCompress'
import {
  deleteMediaBlob,
  formatBytes,
  getMediaBlob,
  putMediaBlob,
} from './mediaStore'
import {
  deleteClientScanRemote,
  fetchClientScanRemote,
  isClientScansApiConfigured,
  uploadClientScanRemote,
} from './clientScansApi'

export { isClientScansApiConfigured }

export type ClientScanKind = 'passport' | 'registration'

export type ClientScanRef = {
  id: string
  kind: ClientScanKind
  name: string
  mime: string
  size: number
  uploadedAt: string
  /** Залито на API (диск на сервере) */
  remote?: boolean
}

/** Max per scan (passport PDF / photo). */
export const MAX_CLIENT_SCAN_BYTES = 8 * 1024 * 1024

export const CLIENT_SCAN_ACCEPT = 'image/*,application/pdf'

export function isAllowedScanMime(mime: string): boolean {
  const m = (mime || '').toLowerCase()
  return m.startsWith('image/') || m === 'application/pdf'
}

export function parseScanRef(raw: string | undefined | null): ClientScanRef | null {
  const s = (raw || '').trim()
  if (!s) return null
  if (!s.startsWith('{')) return null
  try {
    const o = JSON.parse(s) as Partial<ClientScanRef>
    if (!o?.id || !o.name) return null
    const kind: ClientScanKind =
      o.kind === 'registration' ? 'registration' : 'passport'
    return {
      id: String(o.id),
      kind,
      name: String(o.name),
      mime: String(o.mime || 'application/octet-stream'),
      size: Number(o.size) || 0,
      uploadedAt: String(o.uploadedAt || ''),
      remote: Boolean(o.remote),
    }
  } catch {
    return null
  }
}

export function serializeScanRef(ref: ClientScanRef | null): string {
  if (!ref) return ''
  return JSON.stringify(ref)
}

/** Legacy plain-text path in files_* — show as label only, no blob. */
export function legacyScanLabel(raw: string | undefined | null): string {
  const s = (raw || '').trim()
  if (!s || s.startsWith('{')) return ''
  return s
}

function newScanId(clientId: string, kind: ClientScanKind): string {
  return `cscan-${clientId}-${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
}

export async function attachClientScan(
  clientId: string,
  kind: ClientScanKind,
  file: File,
): Promise<ClientScanRef> {
  if (!isAllowedScanMime(file.type || '')) {
    throw new Error('Нужны изображение или PDF')
  }
  let upload = file
  const mimeIn = (file.type || '').toLowerCase()
  if (mimeIn.startsWith('image/')) {
    const prepared = await prepareMediaUpload(file, {
      maxBytes: MAX_CLIENT_SCAN_BYTES,
      targetBytes: 1.2 * 1024 * 1024,
      maxSide: 2000,
    })
    upload = prepared.file
  } else if (file.size > MAX_CLIENT_SCAN_BYTES) {
    throw new Error(`Файл больше ${formatBytes(MAX_CLIENT_SCAN_BYTES)}`)
  }
  const id = newScanId(clientId, kind)
  const mime = upload.type || 'application/octet-stream'
  await putMediaBlob(id, upload)

  let remote = false
  if (isClientScansApiConfigured()) {
    try {
      await uploadClientScanRemote({
        id,
        clientId,
        kind,
        name: upload.name,
        mime,
        size: upload.size,
      }, upload)
      remote = true
    } catch (e) {
      console.warn('client scan upload failed, kept in IndexedDB', e)
    }
  }

  return {
    id,
    kind,
    name: upload.name,
    mime,
    size: upload.size,
    uploadedAt: new Date().toISOString(),
    remote,
  }
}

export async function removeClientScan(ref: ClientScanRef | null): Promise<void> {
  if (!ref?.id) return
  await deleteMediaBlob(ref.id)
  if (ref.remote && isClientScansApiConfigured()) {
    try {
      await deleteClientScanRemote(ref.id)
    } catch (e) {
      console.warn('client scan remote delete failed', e)
    }
  }
}

/** Resolve blob for preview/download: IDB first, then API if remote. */
export async function resolveClientScanBlob(
  ref: ClientScanRef,
): Promise<Blob | null> {
  const local = await getMediaBlob(ref.id)
  if (local) return local
  if (ref.remote) {
    return fetchClientScanRemote(ref.id)
  }
  return null
}

export { formatBytes }
