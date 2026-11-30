/** REST: passport/registration scans → disk on feedback-bot (+ meta on client card). */

import { logFetchFailure } from './errorLog'
import { isFeedbackApiConfigured, loadFeedbackApiConfig } from './feedbackConfig'

type ScanKind = 'passport' | 'registration'

const DEFAULT_TIMEOUT_MS = 30_000

function headers(token: string, extra?: HeadersInit): HeadersInit {
  return {
    'X-Feedback-Token': token,
    'ngrok-skip-browser-warning': '1',
    ...(extra ?? {}),
  }
}

async function fetchWithTimeout(
  input: string,
  init: RequestInit & { timeoutMs?: number; logKind?: string } = {},
): Promise<Response> {
  const { timeoutMs = DEFAULT_TIMEOUT_MS, logKind = 'client-scans-api', ...rest } = init
  const ctrl = new AbortController()
  const timer = window.setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    return await fetch(input, { ...rest, signal: ctrl.signal })
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') {
      const msg = `таймаут ${Math.round(timeoutMs / 1000)} с`
      logFetchFailure({ kind: logKind, url: input, error: new Error(msg) })
      throw new Error(msg)
    }
    logFetchFailure({ kind: logKind, url: input, error: e })
    throw e
  } finally {
    window.clearTimeout(timer)
  }
}

async function assertOk(res: Response, kind: string, label: string): Promise<void> {
  if (res.ok) return
  const text = await res.text().catch(() => '')
  logFetchFailure({
    kind,
    url: res.url || label,
    status: res.status,
    bodySnippet: text.slice(0, 200),
  })
  throw new Error(`${label} ${res.status}`)
}

export function isClientScansApiConfigured(): boolean {
  return isFeedbackApiConfigured()
}

export async function uploadClientScanRemote(
  meta: {
    id: string
    clientId: string
    kind: ScanKind
    name: string
    mime: string
    size: number
  },
  blob: Blob,
): Promise<{ id: string; ok: boolean }> {
  const cfg = loadFeedbackApiConfig()
  if (!isFeedbackApiConfigured(cfg)) {
    throw new Error('API не настроен')
  }
  const fd = new FormData()
  fd.append('id', meta.id)
  fd.append('clientId', meta.clientId)
  fd.append('kind', meta.kind)
  fd.append('name', meta.name)
  fd.append('mime', meta.mime || blob.type || 'application/octet-stream')
  fd.append('file', blob, meta.name || meta.id)
  const url = `${cfg.baseUrl}/api/client-scans`
  const res = await fetchWithTimeout(url, {
    method: 'POST',
    headers: headers(cfg.token),
    body: fd,
    timeoutMs: 30_000,
    logKind: 'client-scans-post',
  })
  if (!res.ok) {
    await assertOk(res, 'client-scans-post', 'POST client-scan')
  }
  return (await res.json()) as { id: string; ok: boolean }
}

export async function fetchClientScanRemote(id: string): Promise<Blob | null> {
  const cfg = loadFeedbackApiConfig()
  if (!isFeedbackApiConfigured(cfg)) return null
  const url = `${cfg.baseUrl}/api/client-scans/${encodeURIComponent(id)}`
  const res = await fetchWithTimeout(url, {
    headers: headers(cfg.token),
    timeoutMs: 30_000,
    logKind: 'client-scans-get',
  })
  if (res.status === 404) return null
  if (!res.ok) {
    await assertOk(res, 'client-scans-get', 'GET client-scan')
  }
  return await res.blob()
}

export async function deleteClientScanRemote(id: string): Promise<void> {
  const cfg = loadFeedbackApiConfig()
  if (!isFeedbackApiConfigured(cfg)) return
  const url = `${cfg.baseUrl}/api/client-scans/${encodeURIComponent(id)}`
  const res = await fetchWithTimeout(url, {
    method: 'DELETE',
    headers: headers(cfg.token),
    logKind: 'client-scans-delete',
  })
  if (res.status === 404) return
  if (!res.ok) {
    await assertOk(res, 'client-scans-delete', 'DELETE client-scan')
  }
}
