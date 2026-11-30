import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { loadClients } from '../../lib/clients'
import {
  downloadIssuedDocPdf,
  wizardHrefForDoc,
} from '../../lib/docActions'
import {
  isDocDirtyVsIssued,
  isStandaloneSmeta,
  kindLabel,
  listIssuedDocs,
  statusLabel,
  type IssuedDoc,
  type IssuedDocKind,
} from '../../lib/docRegistry'
import DocCardModal from './DocCardModal'
import {
  Field,
  filterChipCls,
  inputCls,
  registryActionLinkCls,
  registryActionMutedCls,
  registryBadgeCls,
  registryLinkCls,
  registryRowCls,
  registryTableCls,
  registryTbodyCls,
  registryTdCls,
  registryThCls,
  registryTheadCls,
} from './docUi'

const KINDS: { id: '' | IssuedDocKind; label: string }[] = [
  { id: '', label: 'Все' },
  { id: 'design', label: 'Дизайн' },
  { id: 'repair', label: 'Ремонт' },
  { id: 'act', label: 'Акты' },
  { id: 'smeta', label: 'Сметы' },
  { id: 'tz', label: 'ТЗ' },
  { id: 'furniture', label: 'Мебель' },
]

/** Full contracts registry: filters + table. Row → modal card. */
export default function DocRegistryPanel({ title = 'Реестр договоров' }: { title?: string }) {
  const [params, setParams] = useSearchParams()
  const kind = (params.get('kind') || '') as '' | IssuedDocKind
  const [q, setQ] = useState(params.get('q') || '')
  const [clientId, setClientId] = useState(params.get('clientId') || '')
  const [objectId, setObjectId] = useState(params.get('objectId') || '')
  const [tick, setTick] = useState(0)
  const [busyId, setBusyId] = useState('')
  const [err, setErr] = useState('')
  const [cardDocId, setCardDocId] = useState('')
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

  const docs = useMemo(
    () => {
      void tick
      return listIssuedDocs({
        kind: kind || undefined,
        clientId: clientId || undefined,
        objectId: objectId || undefined,
        q: q || undefined,
      })
    },
    [kind, clientId, objectId, q, tick],
  )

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
      setTick((t) => t + 1)
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Не удалось скачать PDF')
    } finally {
      setBusyId('')
    }
  }

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-gray-800">{title}</h2>
        <button
          type="button"
          className="text-xs text-blue-700 hover:underline"
          onClick={() => setTick((t) => t + 1)}
        >
          Обновить
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {KINDS.map((k) => (
          <button
            key={k.id || 'all'}
            type="button"
            onClick={() => setKind(k.id)}
            className={filterChipCls(kind === k.id)}
          >
            {k.label}
          </button>
        ))}
      </div>

      <div className="grid gap-2 rounded-lg border border-gray-200 bg-white p-3 shadow-sm sm:grid-cols-3">
        <Field label="Поиск">
          <input
            className={inputCls}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="№, адрес, название…"
          />
        </Field>
        <Field label="Клиент">
          <select
            className={inputCls}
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
            className={inputCls}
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

      {err && (
        <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {err}
        </p>
      )}

      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white shadow-sm">
        <table className={registryTableCls}>
          <thead className={registryTheadCls}>
            <tr>
              <th className={registryThCls}>Тип</th>
              <th className={registryThCls}>№</th>
              <th className={registryThCls}>Клиент</th>
              <th className={`hidden md:table-cell ${registryThCls}`}>Объект</th>
              <th className={registryThCls}>Статус</th>
              <th className={`hidden sm:table-cell ${registryThCls}`}>Сумма</th>
              <th className={registryThCls}>Действия</th>
            </tr>
          </thead>
          <tbody className={registryTbodyCls}>
            {docs.length === 0 ? (
              <tr>
                <td colSpan={7} className={`${registryTdCls} py-6 text-center text-gray-500`}>
                  Нет записей — выпустите первый договор из плитки выше.
                </td>
              </tr>
            ) : (
              docs.map((d) => {
                const c = clients.find((x) => x.id === d.clientId)
                const href = wizardHrefForDoc(d)
                const dirty = isDocDirtyVsIssued(d)
                return (
                  <tr
                    key={d.id}
                    className={registryRowCls}
                    onClick={() => openCard(d)}
                  >
                    <td className={`${registryTdCls} font-medium text-gray-900`}>
                      {kindLabel(d.kind)}
                      {isStandaloneSmeta(d) && (
                        <span className="mt-0.5 block text-[10px] font-normal text-gray-500">
                          без договора
                        </span>
                      )}
                    </td>
                    <td className={`${registryTdCls} text-gray-700`}>
                      {d.kind === 'act'
                        ? `этап ${d.actStageNumber ?? '—'}`
                        : d.contractNumber || '—'}
                    </td>
                    <td className={registryTdCls} onClick={(e) => e.stopPropagation()}>
                      {c ? (
                        <Link to={`/clients/${c.id}/docs`} className={registryLinkCls}>
                          {c.name}
                        </Link>
                      ) : isStandaloneSmeta(d) ? (
                        <span className="text-gray-400">—</span>
                      ) : (
                        d.clientId
                      )}
                    </td>
                    <td
                      className={`hidden max-w-[14rem] truncate text-gray-600 md:table-cell ${registryTdCls}`}
                    >
                      {d.objectAddress || '—'}
                    </td>
                    <td className={registryTdCls}>
                      <span className={registryBadgeCls}>{statusLabel(d.status)}</span>
                      {dirty && (
                        <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-900">
                          изм.
                        </span>
                      )}
                    </td>
                    <td className={`hidden text-gray-700 sm:table-cell ${registryTdCls}`}>
                      {d.total != null
                        ? `${d.total.toLocaleString('ru-RU')} ₽`
                        : '—'}
                    </td>
                    <td className={registryTdCls} onClick={(e) => e.stopPropagation()}>
                      <div className="flex min-w-0 flex-col gap-1 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-2 sm:gap-y-0.5">
                        <button
                          type="button"
                          className={registryActionLinkCls}
                          onClick={() => openCard(d)}
                        >
                          Открыть
                        </button>
                        {d.kind !== 'furniture' && (
                          <button
                            type="button"
                            disabled={busyId === d.id}
                            className={`${registryActionLinkCls} disabled:opacity-40`}
                            onClick={(e) => void downloadPdf(d, e)}
                          >
                            {busyId === d.id ? 'PDF…' : 'Скачать'}
                          </button>
                        )}
                        {href && d.kind !== 'furniture' && (
                          <Link
                            to={href}
                            className={`hidden sm:inline ${registryActionMutedCls}`}
                          >
                            Изменить
                          </Link>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      {cardDocId && (
        <DocCardModal
          docId={cardDocId}
          onClose={() => {
            setCardDocId('')
            setTick((t) => t + 1)
          }}
        />
      )}
    </section>
  )
}
