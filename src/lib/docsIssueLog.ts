/**
 * Structured logs for the document issue → registry chain.
 * Always-on console prefix for live GitHub Pages diagnosis (DevTools → Console).
 * Optional ring buffer in localStorage for copy/paste.
 */

export const DOCS_ISSUE_LOG_PREFIX = '[samostroy:docs]'
export const DOCS_ISSUE_LOG_KEY = 'samostroy:docs_issue_log_v1'
const MAX_ENTRIES = 100

export type DocsIssueLogEntry = {
  at: string
  event: string
  wizard?: string
  [key: string]: unknown
}

function loadBuffer(): DocsIssueLogEntry[] {
  try {
    const raw = localStorage.getItem(DOCS_ISSUE_LOG_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as DocsIssueLogEntry[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function loadDocsIssueLog(): DocsIssueLogEntry[] {
  return loadBuffer()
}

export function clearDocsIssueLog(): void {
  try {
    localStorage.removeItem(DOCS_ISSUE_LOG_KEY)
  } catch {
    /* ignore */
  }
}

/** One high-signal object per event. */
export function logDocs(
  event: string,
  data?: Record<string, unknown> & { wizard?: string },
): DocsIssueLogEntry {
  const entry: DocsIssueLogEntry = {
    at: new Date().toISOString(),
    event,
    ...data,
  }
  try {
    console.log(DOCS_ISSUE_LOG_PREFIX, event, entry)
  } catch {
    /* ignore */
  }
  try {
    const next = [entry, ...loadBuffer()].slice(0, MAX_ENTRIES)
    localStorage.setItem(DOCS_ISSUE_LOG_KEY, JSON.stringify(next))
  } catch {
    /* quota / private mode */
  }
  return entry
}

/** Compact record shape for registry diagnostics. */
export function docLogShape(doc: {
  id: string
  kind: string
  status: string
  contractNumber?: string
  clientId?: string
  objectId?: string
  parentContractId?: string
  calcVersionId?: string
  total?: number
  title?: string
}): Record<string, unknown> {
  return {
    id: doc.id,
    kind: doc.kind,
    status: doc.status,
    contractNumber: doc.contractNumber ?? null,
    clientId: doc.clientId ?? null,
    objectId: doc.objectId ?? null,
    parentContractId: doc.parentContractId ?? null,
    calcVersionId: doc.calcVersionId ?? null,
    total: doc.total ?? null,
    title: doc.title ?? null,
  }
}
