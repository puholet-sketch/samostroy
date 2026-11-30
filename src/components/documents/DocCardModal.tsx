import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { getCalcVersion } from '../../lib/calcVersions'
import { loadClients } from '../../lib/clients'
import { getDesignTariff } from '../../lib/designTariffs'
import { downloadIssuedDocPdf, wizardHrefForDoc } from '../../lib/docActions'
import {
  getIssuedDoc,
  isDocDirtyVsIssued,
  isStandaloneSmeta,
  kindLabel,
  statusLabel,
  type IssuedDoc,
} from '../../lib/docRegistry'
import { formatMoney } from '../../lib/moneyRu'

type Props = {
  docId: string
  onClose: () => void
}

function isoDot(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  return m ? `${m[3]}.${m[2]}.${m[1]}` : iso
}

function Attr({ label, value }: { label: string; value: React.ReactNode }) {
  if (value == null || value === '') return null
  return (
    <div className="min-w-0 border-b border-gray-100 py-1.5 last:border-b-0">
      <dt className="text-[11px] font-medium text-gray-500">{label}</dt>
      <dd className="mt-0.5 break-words text-sm leading-snug text-gray-900">{value}</dd>
    </div>
  )
}

function docHeading(doc: IssuedDoc): string {
  const date = isoDot(doc.docDate || doc.createdAt.slice(0, 10))
  const kind = kindLabel(doc.kind)
  if (doc.kind === 'act') {
    return `${kind} этап ${doc.actStageNumber ?? '—'} · ${date}`
  }
  const num = doc.contractNumber || '—'
  return `${kind} №${num} · ${date}`
}

function docSubtitle(doc: IssuedDoc): string {
  const bits: string[] = []
  if (isStandaloneSmeta(doc)) bits.push('без договора')
  if (doc.kind === 'design' && doc.tariffId) {
    const tariff = getDesignTariff(doc.tariffId)
    bits.push(tariff.label)
    const rate = doc.ratePerM2 ?? tariff.ratePerM2
    if (rate != null) bits.push(`${rate.toLocaleString('ru-RU')} ₽/м²`)
  } else if (doc.kind === 'act' && doc.stageName) {
    bits.push(doc.stageName)
  } else if (doc.title) {
    bits.push(doc.title)
  }
  return bits.join(' · ')
}

export default function DocCardModal({ docId, onClose }: Props) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [tick, setTick] = useState(0)

  const doc = useMemo(() => {
    void tick
    return getIssuedDoc(docId)
  }, [docId, tick])

  const clients = useMemo(() => {
    void tick
    return loadClients()
  }, [tick])

  if (!doc) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4"
        role="dialog"
        aria-modal="true"
        onClick={onClose}
      >
        <div
          className="w-full max-w-lg rounded-t-xl bg-white p-4 shadow-lg sm:rounded-xl"
          onClick={(e) => e.stopPropagation()}
        >
          <p className="text-sm text-gray-700">Документ не найден.</p>
          <button
            type="button"
            className="mt-3 rounded-md border border-gray-300 px-3 py-1.5 text-sm"
            onClick={onClose}
          >
            Закрыть
          </button>
        </div>
      </div>
    )
  }

  const client = clients.find((c) => c.id === doc.clientId)
  const object = client?.objects.find((o) => o.id === doc.objectId)
  const calc = doc.calcVersionId ? getCalcVersion(doc.calcVersionId) : undefined
  const dirty = isDocDirtyVsIssued(doc)
  const href = wizardHrefForDoc(doc)
  const canPdf = doc.kind !== 'furniture'
  const heading = docHeading(doc)
  const subtitle = docSubtitle(doc)

  const address =
    doc.objectAddress ||
    object?.address ||
    object?.title ||
    doc.objectTitle ||
    undefined
  const areaM2 =
    doc.areaM2 != null && doc.areaM2 > 0
      ? doc.areaM2
      : object?.areaM2 != null && object.areaM2 > 0
        ? object.areaM2
        : undefined

  async function download(reissue: boolean) {
    setErr('')
    setBusy(true)
    try {
      const fresh = getIssuedDoc(docId)
      if (!fresh) throw new Error('Документ не найден')
      await downloadIssuedDocPdf(fresh)
      setTick((t) => t + 1)
      if (reissue) {
        /* fingerprint обновлён в downloadIssuedDocPdf */
      }
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Не удалось скачать PDF')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="doc-card-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-t-xl bg-white shadow-lg ring-1 ring-black/5 sm:rounded-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-gray-100 px-4 py-2.5">
          <div className="min-w-0">
            <h2
              id="doc-card-title"
              className="truncate text-base font-semibold leading-snug text-gray-900"
              title={heading}
            >
              {heading}
            </h2>
            {subtitle && (
              <p className="mt-0.5 truncate text-xs text-gray-500" title={subtitle}>
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            className="shrink-0 rounded-md border border-gray-300 px-2 py-0.5 text-xs text-gray-700 hover:bg-gray-50"
            onClick={onClose}
          >
            Закрыть
          </button>
        </div>

        <div className="overflow-y-auto px-4 py-2">
          <dl className="grid grid-cols-2 gap-x-4">
            <Attr label="Статус" value={statusLabel(doc.status)} />
            <Attr
              label="Дата документа"
              value={isoDot(doc.docDate || doc.createdAt.slice(0, 10))}
            />
            <Attr
              label="Клиент"
              value={
                client ? (
                  <Link
                    to={`/clients/${client.id}/docs`}
                    className="text-blue-700 hover:underline"
                    onClick={onClose}
                  >
                    {client.name}
                  </Link>
                ) : isStandaloneSmeta(doc) ? (
                  'не указан (смета без договора)'
                ) : (
                  doc.clientId || '—'
                )
              }
            />
            <Attr label="Город" value={doc.city} />
            <Attr label="Адрес" value={address} />
            <Attr
              label="Сумма"
              value={
                doc.total != null ? `${formatMoney(doc.total)} ₽` : undefined
              }
            />
            <Attr
              label="Площадь"
              value={areaM2 != null ? `${areaM2} м²` : undefined}
            />
            <Attr
              label="Срок"
              value={
                doc.workDays != null ? `${doc.workDays} раб. дн.` : undefined
              }
            />
            {doc.kind === 'act' && (
              <>
                <Attr label="Этап" value={doc.stageName} />
                <Attr
                  label="Оплачено"
                  value={
                    doc.paid != null ? `${formatMoney(doc.paid)} ₽` : undefined
                  }
                />
              </>
            )}
            {doc.plannedStartDate && (
              <Attr label="Старт работ" value={isoDot(doc.plannedStartDate)} />
            )}
            {(calc || doc.calcVersionId) && (
              <>
                <Attr
                  label="Версия расчёта"
                  value={calc?.label || doc.calcVersionId}
                />
                <Attr
                  label="Скидка"
                  value={
                    (calc?.discountPct ?? doc.discountPct)
                      ? `${calc?.discountPct ?? doc.discountPct} %`
                      : undefined
                  }
                />
                <Attr
                  label="Строк"
                  value={
                    calc?.lines?.length != null
                      ? String(calc.lines.length)
                      : doc.actLines?.length != null
                        ? String(doc.actLines.length)
                        : undefined
                  }
                />
              </>
            )}
          </dl>

          {dirty && (
            <p className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">
              После последнего выпуска данные изменились. Можно перевыпустить PDF
              или скачать эквивалент по текущим полям.
            </p>
          )}

          {err && (
            <p className="mt-2 rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-sm text-red-800">
              {err}
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5 border-t border-gray-100 px-4 py-2">
          {canPdf && (
            <button
              type="button"
              disabled={busy}
              className="inline-flex h-9 flex-1 items-center justify-center rounded-md bg-blue-600 px-3 text-sm font-medium text-white disabled:opacity-40 sm:flex-none"
              onClick={() => void download(false)}
            >
              {busy ? 'PDF…' : 'Скачать'}
            </button>
          )}
          {canPdf && dirty && (
            <button
              type="button"
              disabled={busy}
              className="inline-flex h-9 flex-1 items-center justify-center rounded-md border border-amber-400 bg-amber-50 px-3 text-sm font-medium text-amber-950 disabled:opacity-40 sm:flex-none"
              onClick={() => void download(true)}
            >
              {busy ? 'PDF…' : 'Перевыпустить'}
            </button>
          )}
          {href && doc.kind !== 'furniture' && (
            <Link
              to={href}
              className="inline-flex h-9 flex-1 items-center justify-center rounded-md border border-gray-300 px-3 text-sm font-medium text-gray-800 hover:bg-gray-50 sm:flex-none"
              onClick={onClose}
            >
              Изменить
            </Link>
          )}
          {isStandaloneSmeta(doc) && (
            <Link
              to={`/documents/repair?fromSmetaId=${encodeURIComponent(doc.id)}`}
              className="inline-flex h-9 flex-1 items-center justify-center rounded-md border border-emerald-300 bg-emerald-50 px-3 text-sm font-medium text-emerald-900 hover:bg-emerald-100 sm:flex-none"
              onClick={onClose}
            >
              Перенести в договор
            </Link>
          )}
        </div>
      </div>
    </div>
  )
}
