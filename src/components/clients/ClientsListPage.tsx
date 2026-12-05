import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { flushSync } from 'react-dom'
import { useAuth } from '../../contexts/AuthContext'
import { usePageHeaderActions } from '../../contexts/PageHeaderContext'
import { filterClientsForUser } from '../../lib/clientAcl'
import {
  CHANNEL_OPTIONS,
  emptyClient,
  hydrateLocalCrmIfEmpty,
  loadClients,
  matchClientFilters,
  saveClients,
  sortClientsRecentFirst,
  type ClientCard,
} from '../../lib/clients'
import {
  listIssuedDocs,
  type IssuedDoc,
  type IssuedDocKind,
} from '../../lib/docRegistry'
import {
  btnSecondaryCls,
  btnSoftPrimaryCls,
  inputCompactCls,
  registryLinkCls,
  registryRowCls,
  registryTableCls,
  registryTbodyCls,
  registryTdCls,
  registryThCls,
  registryTheadCls,
  uiBodyCls,
  uiPanelCls,
} from '../documents/docUi'
import { PhoneActions } from '../ui/PhoneActions'

/** Kinds that count as «с договорами» for the clients list filter. */
const CONTRACT_DOC_KINDS: IssuedDocKind[] = [
  'design',
  'repair',
  'smeta',
  'act',
  'tz',
]

/** Registry kinds that can put a client «в работе». */
const IN_WORK_DOC_KINDS: IssuedDocKind[] = ['repair', 'act', 'design']

const IN_WORK_FILTER_HINT =
  'Договор ремонта в работе, акты или согласованный дизайн'
const WITH_DOCS_FILTER_HINT =
  'Есть выпущенные документы в реестре: дизайн, ремонт, смета, акт, ТЗ'

/**
 * «В работе» по реестру (SoT), не по mock-флагу объекта:
 * repair со статусом issued|agreed, любой act, design со статусом agreed.
 */
function isInWorkIssuedDoc(d: IssuedDoc): boolean {
  if (d.kind === 'act') return true
  if (d.kind === 'design') return d.status === 'agreed'
  if (d.kind === 'repair') return d.status === 'issued' || d.status === 'agreed'
  return false
}

/** clientId → число уникальных объектов по in-work документам реестра. */
function buildInWorkObjectCounts(): Map<string, number> {
  const docs = listIssuedDocs({ kind: IN_WORK_DOC_KINDS }).filter(isInWorkIssuedDoc)
  const objectsByClient = new Map<string, Set<string>>()
  const bareClient = new Set<string>()
  for (const d of docs) {
    if (!d.clientId) continue
    if (d.objectId) {
      let set = objectsByClient.get(d.clientId)
      if (!set) {
        set = new Set()
        objectsByClient.set(d.clientId, set)
      }
      set.add(d.objectId)
    } else {
      bareClient.add(d.clientId)
    }
  }
  const counts = new Map<string, number>()
  for (const [id, set] of objectsByClient) {
    counts.set(id, set.size)
  }
  for (const id of bareClient) {
    if (!counts.has(id)) counts.set(id, 1)
  }
  return counts
}

/** Fallback if no data row is mounted yet (py-2 + ~20px line ≈ 41). */
const ROW_H_FALLBACK = 41
const PAGE_SIZE_MIN = 3
const PAGE_SIZE_MAX = 40

/** AppShell header h-14 + main py-4 top/bottom */
const VIEWPORT_FILL =
  'flex h-[calc(100dvh-3.5rem-2rem-env(safe-area-inset-bottom,0px))] max-h-[calc(100dvh-3.5rem-2rem-env(safe-area-inset-bottom,0px))] flex-col overflow-hidden'

export default function ClientsListPage() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const [clients, setClients] = useState<ClientCard[]>(() => loadClients())
  const [qName, setQName] = useState('')
  const [qPhone, setQPhone] = useState('')
  const [qChannel, setQChannel] = useState('')
  /** Клиенты «в работе» по реестру: repair issued|agreed, act, design agreed */
  const [onlyInWork, setOnlyInWork] = useState(false)
  /** Клиенты с ≥1 выданным документом (design/repair/smeta/act/tz) */
  const [onlyWithDocs, setOnlyWithDocs] = useState(false)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)

  const scrollRef = useRef<HTMLDivElement>(null)
  const theadRef = useRef<HTMLTableSectionElement>(null)

  useEffect(() => {
    document.title = 'Клиенты — СамоСтрой'
  }, [])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      if (clients.length > 0) return
      await hydrateLocalCrmIfEmpty()
      const next = loadClients()
      if (!cancelled && next.length > 0) setClients(next)
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (clients.length === 0) return
    saveClients(clients)
  }, [clients])

  /**
   * Safari/WebKit: sync setState + navigate in the same click from a header
   * button (ported via context) often keeps the URL on /clients while state
   * already shows «Новый клиент». Persist first, flush the list update, then
   * navigate on the next macrotask.
   */
  const addClient = useCallback(() => {
    const row = emptyClient({
      name: 'Новый клиент',
      tag: 'лид',
      createdBy: user?.id,
    })
    const to = `/clients/${row.id}/main`
    flushSync(() => {
      setClients((prev) => {
        const next = [row, ...prev]
        try {
          saveClients(next)
        } catch {
          /* private mode / quota — card still gets row via location.state */
        }
        return next
      })
      setPage(1)
    })
    window.setTimeout(() => {
      navigate(to, { state: { seedClient: row } })
    }, 0)
  }, [navigate, user?.id])

  const headerBtn = useMemo(
    () => (
      <button
        type="button"
        onClick={addClient}
        className={btnSoftPrimaryCls}
      >
        + Новый клиент
      </button>
    ),
    [addClient],
  )
  usePageHeaderActions(headerBtn)

  const inWorkObjectCounts = useMemo(() => buildInWorkObjectCounts(), [clients])

  const filtered = useMemo(() => {
    const withDocs = onlyWithDocs
      ? new Set(
          listIssuedDocs({ kind: CONTRACT_DOC_KINDS })
            .map((d) => d.clientId)
            .filter(Boolean),
        )
      : null
    const scoped = filterClientsForUser(clients, user)
    const matched = scoped.filter((c) => {
      if (!matchClientFilters(c, { name: qName, phone: qPhone, channel: qChannel })) {
        return false
      }
      if (onlyInWork && !inWorkObjectCounts.has(c.id)) {
        return false
      }
      if (withDocs && !withDocs.has(c.id)) {
        return false
      }
      return true
    })
    return sortClientsRecentFirst(matched)
  }, [clients, user, qName, qPhone, qChannel, onlyInWork, onlyWithDocs, inWorkObjectCounts])

  /** Сколько строк помещается в высоту скролл-контейнера (ResizeObserver). */
  useEffect(() => {
    const el = scrollRef.current
    if (!el || typeof ResizeObserver === 'undefined') return

    const measure = () => {
      const theadH = theadRef.current?.offsetHeight ?? 40
      const sample = el.querySelector<HTMLElement>('tbody tr[data-client-row]')
      const rowH = sample?.offsetHeight || ROW_H_FALLBACK
      const avail = Math.max(0, el.clientHeight - theadH)
      const n = Math.min(
        PAGE_SIZE_MAX,
        Math.max(PAGE_SIZE_MIN, Math.floor(avail / rowH) || PAGE_SIZE_MIN),
      )
      setPageSize((prev) => (prev === n ? prev : n))
    }

    const ro = new ResizeObserver(measure)
    ro.observe(el)
    measure()
    return () => ro.disconnect()
  }, [filtered.length])

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const safePage = Math.min(page, totalPages)

  useEffect(() => {
    setPage(1)
  }, [qName, qPhone, qChannel, onlyInWork, onlyWithDocs])

  useEffect(() => {
    if (page > totalPages) setPage(totalPages)
  }, [page, totalPages])

  const pageRows = useMemo(() => {
    const start = (safePage - 1) * pageSize
    return filtered.slice(start, start + pageSize)
  }, [filtered, safePage, pageSize])

  const from = filtered.length === 0 ? 0 : (safePage - 1) * pageSize + 1
  const to = Math.min(safePage * pageSize, filtered.length)

  return (
    <div className={VIEWPORT_FILL}>
      <div className={`flex min-h-0 flex-1 flex-col ${uiPanelCls}`}>
        <form
          className="mb-2.5 grid shrink-0 grid-cols-1 gap-1.5 sm:flex sm:flex-wrap sm:items-center"
          onSubmit={(e) => {
            e.preventDefault()
            // Enter / «Найти»: зафиксировать trim; список уже фильтруется live по onChange.
            setQName((v) => v.trim())
            setQPhone((v) => v.trim())
          }}
        >
          <input
            className={`${inputCompactCls} w-full sm:w-44`}
            placeholder="ФИО"
            value={qName}
            onChange={(e) => setQName(e.target.value)}
            autoComplete="off"
          />
          <input
            className={`${inputCompactCls} w-full tabular-nums sm:w-40`}
            placeholder="Телефон"
            inputMode="tel"
            value={qPhone}
            onChange={(e) => setQPhone(e.target.value)}
            autoComplete="off"
          />
          <div className="grid grid-cols-1 gap-1.5 sm:contents">
            <select
              className={`${inputCompactCls} w-full sm:max-w-xs sm:flex-1`}
              value={qChannel}
              onChange={(e) => setQChannel(e.target.value)}
            >
              <option value="">Канал</option>
              {CHANNEL_OPTIONS.map((ch) => (
                <option key={ch} value={ch}>
                  {ch}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-1.5 sm:contents">
              <label
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-gray-300 bg-white px-2 text-xs text-gray-800 shadow-sm"
                title={IN_WORK_FILTER_HINT}
              >
                <input
                  type="checkbox"
                  checked={onlyInWork}
                  onChange={(e) => setOnlyInWork(e.target.checked)}
                />
                <span className="whitespace-nowrap">В работе</span>
              </label>
              <label
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-gray-300 bg-white px-2 text-xs text-gray-800 shadow-sm"
                title={WITH_DOCS_FILTER_HINT}
              >
                <input
                  type="checkbox"
                  checked={onlyWithDocs}
                  onChange={(e) => setOnlyWithDocs(e.target.checked)}
                />
                <span className="whitespace-nowrap">С договорами</span>
              </label>
              <button
                type="submit"
                className={`${btnSecondaryCls} min-w-[5.5rem]`}
              >
                Найти
              </button>
            </div>
          </div>
          <p className="col-span-full hidden text-[10px] leading-snug text-gray-400 sm:block sm:basis-full sm:w-full">
            <span title={IN_WORK_FILTER_HINT}>В работе</span>
            {' — ремонт в работе / акты / согласованный дизайн · '}
            <span title={WITH_DOCS_FILTER_HINT}>С договорами</span>
            {' — любой выпущенный док в реестре'}
          </p>
        </form>

        <div
          ref={scrollRef}
          className="min-h-0 flex-1 overflow-auto rounded-md border border-gray-200"
        >
          <table className={registryTableCls}>
            <thead
              ref={theadRef}
              className={`sticky top-0 z-10 shadow-[0_1px_0_0_rgba(229,231,235,1)] ${registryTheadCls}`}
            >
              <tr>
                <th className={`min-w-[9rem] sm:min-w-[14rem] ${registryThCls}`}>
                  ФИО / Организация
                </th>
                <th className={`whitespace-nowrap ${registryThCls}`}>Телефон</th>
                <th className={`hidden whitespace-nowrap md:table-cell ${registryThCls}`}>
                  Город
                </th>
                <th className={`whitespace-nowrap ${registryThCls}`}>В работе</th>
              </tr>
            </thead>
            <tbody className={`${registryTbodyCls} bg-white`}>
              {pageRows.length === 0 && (
                <tr>
                  <td colSpan={4} className={`${registryTdCls} py-6 text-center text-gray-500`}>
                    Ничего не найдено
                  </td>
                </tr>
              )}
              {pageRows.map((c) => {
                const inWorkCount = inWorkObjectCounts.get(c.id) ?? 0
                return (
                  <tr
                    key={c.id}
                    data-client-row
                    className={registryRowCls}
                    onClick={() => navigate(`/clients/${c.id}/main`)}
                  >
                    <td
                      className={`min-w-[9rem] whitespace-nowrap font-medium text-gray-900 sm:min-w-[14rem] ${registryTdCls}`}
                    >
                      <Link
                        to={`/clients/${c.id}/main`}
                        className={`whitespace-nowrap ${registryLinkCls}`}
                        onClick={(e) => e.stopPropagation()}
                        title={c.name || 'Без имени'}
                      >
                        {c.name || 'Без имени'}
                      </Link>
                    </td>
                    <td className={`whitespace-nowrap ${registryTdCls}`}>
                      <PhoneActions
                        phone={c.mobile}
                        showNumber
                        size="sm"
                        stopPropagation
                        active={c.messengers}
                      />
                    </td>
                    <td
                      className={`hidden whitespace-nowrap text-gray-600 md:table-cell ${registryTdCls}`}
                    >
                      {c.city || '—'}
                    </td>
                    <td className={`whitespace-nowrap ${registryTdCls}`}>
                      {inWorkCount > 0 ? (
                        <span
                          className="rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] text-emerald-800"
                          title={IN_WORK_FILTER_HINT}
                        >
                          {inWorkCount} об.
                        </span>
                      ) : (
                        <span className="text-[11px] text-gray-400">—</span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {filtered.length > 0 && (
          <div className={`mt-2.5 flex shrink-0 flex-wrap items-center justify-between gap-2 ${uiBodyCls}`}>
            <p>
              {from}–{to} из {filtered.length}
              <span className="ml-1 text-[11px] text-gray-400">
                (по {pageSize} на экран, новые сверху)
              </span>
            </p>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className={btnSecondaryCls}
              >
                ← Назад
              </button>
              <span className="tabular-nums px-2 text-[11px] text-gray-500">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className={btnSecondaryCls}
              >
                Вперёд →
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
