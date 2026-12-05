import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { filterClientsForUser } from '../../lib/clientAcl'
import { loadClients } from '../../lib/clients'
import {
  buildPeriodReportRows,
  defaultPeriodRange,
  type PeriodReportRow,
} from '../../lib/periodReport'
import {
  loadPeriodFilters,
  savePeriodFilters,
  type PeriodReportFilters,
} from '../../lib/periodReportFilters'
import { todayIso } from '../../lib/objectReports'
import {
  btnSecondaryCls,
  btnSoftPrimaryCls,
  Field,
  inputControlCls,
} from '../documents/docUi'

function parseIso(raw: string | null, fallback: string): string {
  if (raw && /^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw
  return fallback
}

function formatRuDate(iso: string): string {
  const [y, m, d] = iso.split('-')
  if (!y || !m || !d) return iso
  return `${d}.${m}.${y}`
}

function escapeCell(s: string): string {
  return s.replace(/\s+/g, ' ').trim()
}

function TruncCell({
  text,
  className = '',
  maxClass = 'max-w-[10rem]',
}: {
  text: string
  className?: string
  maxClass?: string
}) {
  const t = escapeCell(text)
  return (
    <td
      className={`period-trunc ${maxClass} truncate ${className}`}
      title={t || undefined}
    >
      {t || '—'}
    </td>
  )
}

function StatusPill({ status }: { status: PeriodReportRow['status'] }) {
  const ok = status === 'есть'
  return (
    <span
      className={`inline-flex whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-medium ${
        ok
          ? 'bg-emerald-100 text-emerald-800'
          : 'bg-rose-100 text-rose-700'
      }`}
    >
      {ok ? 'есть' : 'нет отчёта'}
    </span>
  )
}

function SummaryStats({ rows }: { rows: PeriodReportRow[] }) {
  const has = rows.filter((r) => r.status === 'есть').length
  const miss = rows.length - has
  const objects = new Set(rows.map((r) => `${r.objectAddress}|${r.objectTitle}`)).size
  return (
    <div className="period-meta mb-3 flex flex-wrap items-center gap-1.5 text-sm text-gray-500">
      <span className="rounded-md bg-gray-100 px-2 py-0.5 text-gray-700">
        Объектов: <strong className="font-semibold tabular-nums">{objects}</strong>
      </span>
      <span className="rounded-md bg-gray-100 px-2 py-0.5 text-gray-700">
        Строк: <strong className="font-semibold tabular-nums">{rows.length}</strong>
      </span>
      <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-emerald-800">
        Есть отчёт: <strong className="font-semibold tabular-nums">{has}</strong>
      </span>
      <span className="rounded-md bg-rose-50 px-2 py-0.5 text-rose-700">
        Нет отчёта: <strong className="font-semibold tabular-nums">{miss}</strong>
      </span>
    </div>
  )
}

export default function PeriodReportPage() {
  const { user } = useAuth()
  const [params] = useSearchParams()
  const defaults = defaultPeriodRange()
  const from = parseIso(params.get('from'), defaults.from)
  const to = parseIso(params.get('to'), defaults.to)
  const urlClientId = params.get('clientId') || ''
  const urlObjectId = params.get('objectId') || ''
  const urlOnlyInWork =
    params.get('onlyInWork') === '1' || params.get('onlyInWork') === 'true'

  const [filters, setFilters] = useState<PeriodReportFilters>(() => {
    const base = loadPeriodFilters()
    // Сводка с /control: все inWork, без клиента/объекта из localStorage.
    if (urlOnlyInWork && !urlClientId && !urlObjectId) {
      return {
        ...base,
        clientId: '',
        objectId: '',
        onlyInWork: true,
      }
    }
    if (urlClientId || urlObjectId) {
      return {
        ...base,
        clientId: urlClientId,
        objectId: urlObjectId,
        onlyInWork: urlOnlyInWork ? true : base.onlyInWork,
      }
    }
    return base
  })
  const clients = useMemo(
    () => filterClientsForUser(loadClients(), user),
    [user],
  )
  const allowedClientIds = useMemo(
    () => new Set(clients.map((c) => c.id)),
    [clients],
  )
  const objects = useMemo(() => {
    const c = clients.find((x) => x.id === filters.clientId)
    return c?.objects ?? []
  }, [clients, filters.clientId])

  useEffect(() => {
    savePeriodFilters(filters)
  }, [filters])

  const rows = useMemo(
    () =>
      buildPeriodReportRows(from, to, {
        clientId: filters.clientId || undefined,
        objectId: filters.objectId || undefined,
        reportPresence: filters.reportPresence,
        onlyInWork: filters.onlyInWork,
        allowedClientIds:
          user?.role === 'manager' ? allowedClientIds : undefined,
      }),
    [from, to, filters, user?.role, allowedClientIds],
  )

  const scopedObjectLabel = useMemo(() => {
    if (!filters.clientId || !filters.objectId) return null
    const c = clients.find((x) => x.id === filters.clientId)
    const o = (c?.objects ?? []).find((x) => x.id === filters.objectId)
    return o?.address || o?.title || null
  }, [clients, filters.clientId, filters.objectId])

  useEffect(() => {
    const scope = scopedObjectLabel ? ` · ${scopedObjectLabel}` : ''
    document.title = `Сводный отчёт ${formatRuDate(from)}–${formatRuDate(to)}${scope} — СамоСтрой`
  }, [from, to, scopedObjectLabel])

  const generatedAt = todayIso()

  return (
    <div className="period-report min-h-screen bg-[#f8fafc] px-4 py-4 text-sm text-gray-800 sm:px-5 sm:py-5">
      <style>{`
        @media print {
          @page {
            size: A4 landscape;
            margin: 10mm;
          }
          .period-report {
            background: #fff !important;
            padding: 0 !important;
            min-height: auto !important;
          }
          .period-toolbar .actions,
          .no-print {
            display: none !important;
          }
          .period-toolbar h1 {
            font-size: 12pt;
          }
          .period-table-wrap {
            border: none !important;
            overflow: visible !important;
            border-radius: 0 !important;
            box-shadow: none !important;
          }
          table.period-table {
            font-size: 8pt;
          }
          .period-table th,
          .period-table td {
            padding: 2px 4px !important;
          }
          .period-table thead {
            display: table-header-group;
          }
          .period-table tr {
            break-inside: avoid;
          }
          .period-table td.period-trunc {
            max-width: none !important;
            white-space: normal !important;
            overflow: visible !important;
            text-overflow: clip !important;
          }
        }
      `}</style>

      <div className="period-toolbar mb-4 flex flex-wrap items-center gap-3">
        <h1 className="m-0 min-w-0 flex-1 text-sm font-semibold leading-snug text-gray-900 sm:text-base">
          Сводный отчёт
          {scopedObjectLabel ? ` · ${scopedObjectLabel}` : ''} · {formatRuDate(from)} —{' '}
          {formatRuDate(to)}
        </h1>
        <div className="actions no-print flex flex-wrap gap-2">
          <button
            type="button"
            className={btnSoftPrimaryCls}
            onClick={() => window.print()}
          >
            Печать / PDF
          </button>
          <Link to="/control" className={btnSecondaryCls}>
            ← К контролю
          </Link>
        </div>
      </div>

      <div className="period-filters no-print mb-3 rounded-md border border-gray-200 bg-white p-3 shadow-sm">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Клиент" className="min-w-[10rem] flex-1 sm:max-w-[16rem]">
            <select
              className={inputControlCls}
              value={filters.clientId}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  clientId: e.target.value,
                  objectId: '',
                }))
              }
            >
              <option value="">Все</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name || c.id}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Объект" className="min-w-[10rem] flex-1 sm:max-w-[16rem]">
            <select
              className={inputControlCls}
              value={filters.objectId}
              onChange={(e) => setFilters((f) => ({ ...f, objectId: e.target.value }))}
              disabled={!filters.clientId}
            >
              <option value="">Все</option>
              {objects.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.address || o.title}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Отчёт" className="min-w-[10rem] flex-1 sm:max-w-[14rem]">
            <select
              className={inputControlCls}
              value={filters.reportPresence}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  reportPresence: e.target.value as PeriodReportFilters['reportPresence'],
                }))
              }
            >
              <option value="">Все дни</option>
              <option value="has">Только с отчётом</option>
              <option value="missing">Только без отчёта</option>
            </select>
          </Field>
          <label className="mb-0.5 flex h-8 cursor-pointer items-center gap-2 text-xs text-gray-700">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-gray-300 text-sky-600 focus:ring-sky-400"
              checked={filters.onlyInWork}
              onChange={(e) => setFilters((f) => ({ ...f, onlyInWork: e.target.checked }))}
            />
            Только «в работе»
          </label>
        </div>
      </div>

      <SummaryStats rows={rows} />

      {rows.length === 0 ? (
        <p className="period-empty my-8 text-sm text-gray-500">
          Нет строк по фильтрам. Снимите фильтры или выберите другие даты / объекты «в работе».
        </p>
      ) : (
        <div className="period-table-wrap overflow-x-auto rounded-md border border-gray-200 bg-white shadow-sm">
          <table className="period-table w-full min-w-[52rem] table-fixed border-collapse text-left text-[13px] leading-snug">
            <colgroup>
              <col className="w-[5.5rem]" />
              <col className="w-[18%]" />
              <col className="w-[12%]" />
              <col className="w-[11%]" />
              <col />
              <col />
              <col className="w-[4rem]" />
              <col className="w-[6.75rem]" />
            </colgroup>
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50 text-[11px] uppercase tracking-wide text-gray-500">
                <th className="whitespace-nowrap px-2 py-2 font-medium">Дата</th>
                <th className="px-2 py-2 font-medium">Адрес</th>
                <th className="px-2 py-2 font-medium">Клиент</th>
                <th className="px-2 py-2 font-medium">Прораб</th>
                <th className="px-2 py-2 font-medium">Сделано</th>
                <th className="px-2 py-2 font-medium">Проблемы</th>
                <th className="whitespace-nowrap px-2 py-2 text-center font-medium">Медиа</th>
                <th className="whitespace-nowrap px-2 py-2 font-medium">Статус</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {rows.map((r, i) => (
                <tr
                  key={`${r.date}-${r.objectAddress}-${r.objectTitle}-${i}`}
                  className="hover:bg-sky-50/40"
                >
                  <td className="whitespace-nowrap px-2 py-2 tabular-nums text-gray-700">
                    {formatRuDate(r.date)}
                  </td>
                  <TruncCell
                    text={r.objectAddress || r.objectTitle}
                    maxClass="max-w-none"
                    className="px-2 py-2 text-gray-900"
                  />
                  <TruncCell
                    text={r.clientName}
                    maxClass="max-w-none"
                    className="px-2 py-2 text-gray-700"
                  />
                  <TruncCell
                    text={r.workerName}
                    maxClass="max-w-none"
                    className="px-2 py-2 text-gray-700"
                  />
                  <TruncCell
                    text={r.workDone}
                    maxClass="max-w-none"
                    className="px-2 py-2 text-gray-700"
                  />
                  <TruncCell
                    text={r.problems}
                    maxClass="max-w-none"
                    className="px-2 py-2 text-gray-700"
                  />
                  <td className="px-2 py-2 text-center tabular-nums text-gray-600">
                    {r.mediaCount}
                  </td>
                  <td className="px-2 py-2">
                    <StatusPill status={r.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="period-foot mt-3 text-xs text-gray-500">
        Сформировано {formatRuDate(generatedAt)}. Источник: локальные отчёты контроля объекта.
        В диалоге печати выберите «Сохранить как PDF».
      </p>
    </div>
  )
}
