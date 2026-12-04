import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { loadClients } from '../../lib/clients'
import {
  downloadIssuedDocPdf,
  wizardHrefForDoc,
} from '../../lib/docActions'
import {
  formatCalcVersionChipLabel,
  getCalcVersion,
} from '../../lib/calcVersions'
import {
  dedupeIssuedDocsByNaturalKey,
  isDocDirtyVsIssued,
  isStandaloneSmeta,
  kindLabel,
  listIssuedDocs,
  statusLabel,
  type IssuedDoc,
  type IssuedDocKind,
} from '../../lib/docRegistry'
import { formatDateRu } from '../../lib/userDisplay'
import DocCardModal from './DocCardModal'
import {
  Field,
  hubFiltersPanelCls,
  inputCompactCls,
  panelStripCls,
  panelTabCompactCls,
  registryActionLinkCls,
  registryActionMutedCls,
  registryActionSepCls,
  registryBadgeCls,
  registryLinkCls,
  registryRowCls,
  registryRowHighlightCls,
  registryTableCls,
  registryTbodyCls,
  registryTdCls,
  registryThCls,
  registryTheadCls,
  registryVersionBadgeCls,
  type DocumentsHighlightState,
} from './docUi'


/** Filter chips — ТЗ / Мебель hidden (docs still appear under «Все»). */
const KINDS: { id: '' | IssuedDocKind; label: string }[] = [
  { id: '', label: 'Все' },
  { id: 'design', label: 'Дизайн' },
  { id: 'repair', label: 'Ремонт' },
  { id: 'act', label: 'Акты' },
  { id: 'smeta', label: 'Сметы' },
]

/** Obsolete deep-link kinds whose chips were removed. */
const HIDDEN_KIND_PARAMS = new Set(['tz', 'furniture'])

const DOCS_STORAGE_KEY = 'samostroy:issued_docs_v1'
const CLIENTS_STORAGE_KEY = 'samostroy:client_cards_v4'

/** Full contracts registry: filters + table. Row → modal card. */
export default function DocRegistryPanel() {
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const kindParam = params.get('kind') || ''
  /** Drop obsolete ?kind=tz|furniture deep-links onto «Все» (chips removed). */
  const kind = (HIDDEN_KIND_PARAMS.has(kindParam) ? '' : kindParam) as '' | IssuedDocKind
  const [q, setQ] = useState(params.get('q') || '')
  const [clientId, setClientId] = useState(params.get('clientId') || '')
  const [objectId, setObjectId] = useState(params.get('objectId') || '')
  const [tick, setTick] = useState(0)
  const [busyId, setBusyId] = useState('')
  const [err, setErr] = useState('')
  const [cardDocId, setCardDocId] = useState('')
  const highlightFromState = (location.state as DocumentsHighlightState | null)?.highlightDocId || ''
  const highlightParam = params.get('highlight') || highlightFromState
  const [highlightId, setHighlightId] = useState(highlightParam)

  const refresh = useCallback(() => setTick((t) => t + 1), [])

  const clients = useMemo(() => {
    void tick
    return loadClients()
  }, [tick])

  useEffect(() => {
    const cid = params.get('clientId') || ''
    const oid = params.get('objectId') || ''
    if (cid) setClientId(cid)
    if (oid) setObjectId(oid)
  }, [params])

  /** Merge historical duplicates (same natural key) once per hub visit. */
  useEffect(() => {
    const result = dedupeIssuedDocsByNaturalKey()
    if (result.removed > 0) refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one-shot on mount / SPA remount
  }, [location.key])

  /** Auto-refresh: mount, SPA return, focus/visibility, cross-tab storage. */
  useEffect(() => {
    refresh()
    const onVis = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    const onStorage = (ev: StorageEvent) => {
      if (
        !ev.key ||
        ev.key === DOCS_STORAGE_KEY ||
        ev.key === CLIENTS_STORAGE_KEY ||
        ev.key.startsWith('samostroy:client_cards')
      ) {
        refresh()
      }
    }
    window.addEventListener('focus', refresh)
    window.addEventListener('pageshow', refresh)
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener('focus', refresh)
      window.removeEventListener('pageshow', refresh)
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('storage', onStorage)
    }
  }, [refresh, location.key])

  useEffect(() => {
    if (!HIDDEN_KIND_PARAMS.has(kindParam)) return
    const next = new URLSearchParams(params)
    next.delete('kind')
    setParams(next, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only rewrite when hidden kind lands
  }, [kindParam, setParams])

  /** Land on issued row from wizard «Вернуться в реестр документов». */
  useEffect(() => {
    if (!highlightParam) return
    setHighlightId(highlightParam)
  }, [highlightParam, location.key])

  const docs = useMemo(
    () => {
      void tick
      return listIssuedDocs({
        kind: kind || undefined,
        clientId: clientId || undefined,
        objectId: objectId || undefined,
        q: q || undefined,
        log: true,
      })
    },
    // log once per filter change / storage refresh — not every keystroke in q
    // eslint-disable-next-line react-hooks/exhaustive-deps -- q logged when tick/filters change
    [kind, clientId, objectId, tick],
  )

  const docsFiltered = useMemo(() => {
    if (!q.trim()) return docs
    const s = q.trim().toLowerCase()
    return docs.filter((d) =>
      [d.title, d.contractNumber, d.objectAddress, d.stageName, d.id]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(s),
    )
  }, [docs, q])

  /** Newest creation first (createdAt), independent of docDate / kind rank from listIssuedDocs. */
  const docsSorted = useMemo(() => {
    return [...docsFiltered].sort((a, b) => {
      const ta = Date.parse(a.createdAt) || 0
      const tb = Date.parse(b.createdAt) || 0
      return tb - ta
    })
  }, [docsFiltered])

  useEffect(() => {
    if (!highlightId) return
    if (!docsSorted.some((d) => d.id === highlightId)) return
    const frame = window.requestAnimationFrame(() => {
      const el = document.querySelector(
        `[data-doc-id="${CSS.escape(highlightId)}"]`,
      ) as HTMLElement | null
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      el?.focus({ preventScroll: true })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [highlightId, docsSorted, tick])

  const client = clients.find((c) => c.id === clientId)
  const objects = client?.objects ?? []

  function setKind(k: '' | IssuedDocKind) {
    const next = new URLSearchParams(params)
    if (k) next.set('kind', k)
    else next.delete('kind')
    setParams(next, { replace: true })
  }

  function openCard(d: IssuedDoc) {
    setCardDocId(d.id)
  }

  async function downloadPdf(d: IssuedDoc, e?: React.MouseEvent) {
    e?.stopPropagation()
    setErr('')
    setBusyId(d.id)
    try {
      await downloadIssuedDocPdf(d)
      refresh()
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Не удалось скачать PDF')
    } finally {
      setBusyId('')
    }
  }

  const tableHead = (
    <thead className={`sticky top-0 z-10 ${registryTheadCls}`}>
      <tr>
        <th className={registryThCls}>№</th>
        <th className={registryThCls}>Дата создания</th>
        <th className={registryThCls}>Тип</th>
        <th className={registryThCls}>Клиент</th>
        <th className={registryThCls}>Объект</th>
        <th className={registryThCls}>Статус</th>
        <th className={registryThCls}>Сумма</th>
        <th className={registryThCls}>Действия</th>
      </tr>
    </thead>
  )

  return (
    <section className="flex min-h-0 flex-1 flex-col gap-3">
      {/* Kind filters — shared panel strip (same language as wizard steps) */}
      <div className={`shrink-0 ${panelStripCls}`}>
        {KINDS.map((k) => (
          <button
            key={k.id || 'all'}
            type="button"
            onClick={() => setKind(k.id)}
            className={panelTabCompactCls(kind === k.id, true)}
          >
            {k.label}
          </button>
        ))}
      </div>

      <div className={hubFiltersPanelCls}>
        <div className="grid gap-2 sm:grid-cols-3">
          <Field label="Поиск">
            <input
              className={inputCompactCls}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="№, адрес, название…"
            />
          </Field>
          <Field label="Клиент">
            <select
              className={inputCompactCls}
              value={clientId}
              onChange={(e) => {
                setClientId(e.target.value)
                setObjectId('')
              }}
            >
              <option value="">Все</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name || c.id}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Объект">
            <select
              className={inputCompactCls}
              value={objectId}
              disabled={!clientId}
              onChange={(e) => setObjectId(e.target.value)}
            >
              <option value="">Все</option>
              {objects.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.address || o.title || o.id}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </div>

      {err && (
        <p className="shrink-0 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {err}
        </p>
      )}

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm">
        {docsSorted.length === 0 ? (
          <>
            <div className="shrink-0 overflow-x-auto">
              <table className={`min-w-[56rem] ${registryTableCls}`}>{tableHead}</table>
            </div>
            <div className="flex min-h-0 flex-1 items-center justify-center px-3 py-6 text-center text-xs text-gray-500">
              Нет записей — выпустите первый договор из плитки выше.
            </div>
          </>
        ) : (
          <div className="min-h-0 flex-1 overflow-auto">
            <table className={`min-w-[56rem] ${registryTableCls}`}>
              {tableHead}
              <tbody className={registryTbodyCls}>
                {docsSorted.map((d) => {
                  const c = clients.find((x) => x.id === d.clientId)
                  const href = wizardHrefForDoc(d)
                  const dirty = isDocDirtyVsIssued(d)
                  const highlighted = highlightId === d.id
                  const calcLabel = d.calcVersionId
                    ? formatCalcVersionChipLabel(
                        getCalcVersion(d.calcVersionId)?.label || '',
                      )
                    : ''
                  const clientName = c?.name?.trim() || ''
                  const objectLabel = d.objectAddress || '—'
                  const showDownload = d.kind !== 'furniture'
                  const showEdit = Boolean(href) && d.kind !== 'furniture'
                  return (
                    <tr
                      key={d.id}
                      data-doc-id={d.id}
                      tabIndex={highlighted ? -1 : undefined}
                      className={`${registryRowCls}${
                        highlighted ? ` ${registryRowHighlightCls}` : ''
                      }`}
                      onClick={() => openCard(d)}
                    >
                      <td className={`${registryTdCls} text-gray-700`}>
                        {d.kind === 'act'
                          ? `этап ${d.actStageNumber ?? '—'}`
                          : d.contractNumber || '—'}
                      </td>
                      <td className={`text-gray-600 ${registryTdCls}`} title={d.createdAt}>
                        {formatDateRu(d.createdAt)}
                      </td>
                      <td className={`${registryTdCls} font-medium text-gray-900`}>
                        {kindLabel(d.kind)}
                        {isStandaloneSmeta(d) && (
                          <span className="ml-1 text-[10px] font-normal text-gray-500">
                            · без договора
                          </span>
                        )}
                      </td>
                      <td className={registryTdCls} onClick={(e) => e.stopPropagation()}>
                        {c ? (
                          <Link
                            to={`/clients/${c.id}/docs`}
                            className={`block max-w-[12rem] truncate ${registryLinkCls}`}
                            title={clientName}
                          >
                            {clientName || c.id}
                          </Link>
                        ) : isStandaloneSmeta(d) ? (
                          <span className="text-gray-400">—</span>
                        ) : (
                          <span className="block max-w-[12rem] truncate" title={d.clientId}>
                            {d.clientId}
                          </span>
                        )}
                      </td>
                      <td
                        className={`max-w-[14rem] truncate text-gray-600 ${registryTdCls}`}
                        title={objectLabel}
                      >
                        {objectLabel}
                      </td>
                      <td className={registryTdCls}>
                        <span className="inline-flex items-center gap-1">
                          <span className={registryBadgeCls}>{statusLabel(d.status)}</span>
                          {dirty && (
                            <span className="inline-block whitespace-nowrap rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-900">
                              изм.
                            </span>
                          )}
                          {calcLabel && (
                            <span
                              className={`max-w-[9rem] truncate ${registryVersionBadgeCls}`}
                              title={calcLabel}
                            >
                              {calcLabel}
                            </span>
                          )}
                        </span>
                      </td>
                      <td className={`text-gray-700 ${registryTdCls}`}>
                        {d.total != null
                          ? `${d.total.toLocaleString('ru-RU')} ₽`
                          : '—'}
                      </td>
                      <td className={registryTdCls} onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
                          <button
                            type="button"
                            className={registryActionLinkCls}
                            onClick={() => openCard(d)}
                          >
                            Открыть
                          </button>
                          {showDownload && (
                            <>
                              <span className={registryActionSepCls} aria-hidden>
                                ·
                              </span>
                              <button
                                type="button"
                                disabled={busyId === d.id}
                                className={`${registryActionLinkCls} disabled:opacity-40`}
                                onClick={(e) => void downloadPdf(d, e)}
                              >
                                {busyId === d.id ? 'PDF…' : 'Скачать'}
                              </button>
                            </>
                          )}
                          {showEdit && (
                            <>
                              <span className={registryActionSepCls} aria-hidden>
                                ·
                              </span>
                              <Link to={href!} className={registryActionMutedCls}>
                                Изменить
                              </Link>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {cardDocId && (
        <DocCardModal
          docId={cardDocId}
          onClose={() => {
            setCardDocId('')
            refresh()
          }}
        />
      )}
    </section>
  )
}
