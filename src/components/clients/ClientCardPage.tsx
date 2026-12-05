import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom'
import { RiAttachment2, RiCloseLine } from '@remixicon/react'
import { useAuth } from '../../contexts/AuthContext'
import { usePageHeaderActions, usePageHeaderMeta } from '../../contexts/PageHeaderContext'
import { canAssignObjectForeman, canViewClient } from '../../lib/clientAcl'
import {
  CHANNEL_OPTIONS,
  deleteClient,
  loadClients,
  saveClients,
  type ClientCard,
  type ClientObject,
} from '../../lib/clients'
import { api } from '../../services/api'
import type { User } from '../../services/types'
import {
  attachClientScan,
  CLIENT_SCAN_ACCEPT,
  formatBytes,
  isClientScansApiConfigured,
  legacyScanLabel,
  MAX_CLIENT_SCAN_BYTES,
  parseScanRef,
  removeClientScan,
  resolveClientScanBlob,
  serializeScanRef,
  type ClientScanKind,
} from '../../lib/clientScans'
import {
  kindLabel,
  listIssuedDocs,
  statusLabel,
} from '../../lib/docRegistry'
import { formatRuPhone } from '../../lib/phoneActions'
import DocCardModal from '../documents/DocCardModal'
import {
  btnDangerCls,
  btnSecondaryCls,
  btnSoftAmberCls,
  btnSoftPrimaryCls,
  inputControlCls as sharedInputCls,
  panelTabCls,
  safeAppReturnPath,
  uiBodyCls,
  uiMutedCls,
  uiPanelCls,
  withReturnQuery,
} from '../documents/docUi'
import { Panel } from '../ui/Kpi'
import { SoftDatePicker } from '../ui/SoftDatePicker'
import { PhoneActions } from '../ui/PhoneActions'

import {
  CLIENT_SECTIONS,
  type ClientSection,
} from './clientSections'

export type { ClientSection }
export { CLIENT_SECTIONS }

function Field({
  label,
  children,
  className = '',
}: {
  label: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <label className={`block min-w-0 ${className}`}>
      <span className="mb-0.5 block text-[11px] font-medium text-gray-500">{label}</span>
      {children}
    </label>
  )
}

/** Hairline section — denser DocCardModal language, no nested gray cards */
/** Shared footprint for card chrome: Физлицо / Удалить / + Объект / row Удалить. */
const cardChromeBtnCls = 'w-[7.5rem] shrink-0'
/** Match shellCls right pad so header «Удалить» shares a vertical with object-panel deletes. */
const headerActionsGutterCls = 'pr-3'

function Section({
  title,
  action,
  children,
}: {
  title: string
  action?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section className="space-y-2">
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-1">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  )
}

const inputCls = `${sharedInputCls} leading-tight placeholder:text-gray-400`

/** Soft pastel tabs — full-width strip; active soft sky like registry kind tabs. */
const tabBtnCls = (on: boolean) => panelTabCls(on, true)

const docRowCls = (on: boolean) =>
  [
    'flex cursor-pointer flex-wrap items-center gap-x-2 gap-y-0.5 rounded-md border px-2 py-1 text-xs text-left transition-colors',
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-300',
    on
      ? 'border-sky-200 bg-sky-100 text-sky-900'
      : 'border-transparent hover:bg-sky-50/80',
  ].join(' ')

const shellCls = `${uiPanelCls} space-y-3`

function ScanAttachField({
  label,
  clientId,
  kind,
  raw,
  onChange,
}: {
  label: string
  clientId: string
  kind: ClientScanKind
  raw: string
  onChange: (next: string) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const ref = parseScanRef(raw)
  const legacy = !ref ? legacyScanLabel(raw) : ''

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError('')
    setBusy(true)
    try {
      if (ref) await removeClientScan(ref)
      const next = await attachClientScan(clientId, kind, file)
      onChange(serializeScanRef(next))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось прикрепить')
    } finally {
      setBusy(false)
    }
  }

  async function onOpen() {
    if (!ref) return
    const blob = await resolveClientScanBlob(ref)
    if (!blob) {
      setError('Файл недоступен в этом браузере (нет локальной копии и API)')
      return
    }
    const url = URL.createObjectURL(blob)
    window.open(url, '_blank', 'noopener,noreferrer')
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }

  async function onRemove() {
    if (!ref && !legacy) return
    if (!window.confirm('Удалить вложение?')) return
    setBusy(true)
    setError('')
    try {
      if (ref) await removeClientScan(ref)
      onChange('')
    } catch {
      setError('Не удалось удалить')
    } finally {
      setBusy(false)
    }
  }

  const hasFile = Boolean(ref) || Boolean(legacy)
  const displayName = ref?.name || legacy

  return (
    <Field label={label}>
      <input
        ref={inputRef}
        type="file"
        accept={CLIENT_SCAN_ACCEPT}
        className="sr-only"
        onChange={(e) => void onFile(e)}
      />
      <div className="flex min-w-0 items-center gap-1.5">
        {hasFile ? (
          <>
            <button
              type="button"
              title={
                ref
                  ? `${ref.name} · ${formatBytes(ref.size)}${ref.remote ? ' · на сервере' : ' · только в браузере'}`
                  : displayName
              }
              disabled={busy || !ref}
              onClick={() => void onOpen()}
              className={`${btnSoftPrimaryCls} min-w-0 flex-1 justify-start gap-1.5 px-2.5`}
            >
              <RiAttachment2 className="h-4 w-4 shrink-0" />
              <span className="truncate">{displayName}</span>
            </button>
            <button
              type="button"
              title="Удалить"
              disabled={busy}
              onClick={() => void onRemove()}
              className={`${btnSecondaryCls} shrink-0 px-2`}
              aria-label="Удалить скан"
            >
              <RiCloseLine className="h-4 w-4" />
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
            className={`${btnSoftPrimaryCls} w-full gap-1.5`}
          >
            <RiAttachment2 className="h-4 w-4 shrink-0" />
            {busy ? 'Загрузка…' : 'Прикрепить'}
          </button>
        )}
      </div>
      {ref && !ref.remote && !isClientScansApiConfigured() && (
        <p className="mt-0.5 text-[10px] text-gray-400">
          Локально (IndexedDB). API не настроен — на сервер не уйдёт.
        </p>
      )}
      {ref && !ref.remote && isClientScansApiConfigured() && (
        <p className="mt-0.5 text-[10px] text-amber-700">
          Сохранено локально; выгрузка на API не удалась — повторите при доступном сервере.
        </p>
      )}
      {error && <p className="mt-0.5 text-[11px] text-rose-600">{error}</p>}
    </Field>
  )
}

type ClientCardLocationState = {
  seedClient?: ClientCard
}

export default function ClientCardPage() {
  const { id, section } = useParams<{ id: string; section?: string }>()
  const [searchParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const { user } = useAuth()
  const isOwner = user?.role === 'owner'
  const [foremanUsers, setForemanUsers] = useState<User[]>([])
  const [clients, setClients] = useState<ClientCard[]>(() => {
    const loaded = loadClients()
    const seed = (location.state as ClientCardLocationState | null)?.seedClient
    if (seed?.id && !loaded.some((c) => c.id === seed.id)) {
      const next = [seed, ...loaded]
      try {
        saveClients(next)
      } catch {
        /* ignore */
      }
      return next
    }
    return loaded
  })
  const [saveMsg, setSaveMsg] = useState('')
  const [cardDocId, setCardDocId] = useState('')
  const skipAutosaveMsg = useRef(true)
  const saveMsgTimer = useRef<number | null>(null)
  const focusObjectId = searchParams.get('objectId') || ''
  const returnTo = safeAppReturnPath(searchParams.get('returnTo'))
  const wantAddObject = searchParams.get('addObject') === '1'
  const addObjectHandled = useRef('')

  const active = (CLIENT_SECTIONS.some((s) => s.id === section) ? section : 'main') as ClientSection

  /** Safari: if deferred navigate wins the race, ensure this id exists in state/storage. */
  useEffect(() => {
    if (!id) return
    setClients((prev) => {
      if (prev.some((c) => c.id === id)) return prev
      const loaded = loadClients()
      if (loaded.some((c) => c.id === id)) return loaded
      const seed = (location.state as ClientCardLocationState | null)?.seedClient
      if (seed?.id === id) {
        const next = [seed, ...loaded]
        try {
          saveClients(next)
        } catch {
          /* ignore */
        }
        return next
      }
      return loaded
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when opening another card
  }, [id])

  const client = useMemo(() => clients.find((c) => c.id === id) ?? null, [clients, id])

  const returnHref = useMemo(() => {
    if (!returnTo) return ''
    const oid = focusObjectId || client?.objects[client.objects.length - 1]?.id || ''
    return withReturnQuery(returnTo, {
      clientId: id || undefined,
      objectId: oid || undefined,
      step: '1',
    })
  }, [returnTo, focusObjectId, client?.objects, id])

  useEffect(() => {
    if (!focusObjectId || active !== 'objects') return
    const t = window.setTimeout(() => {
      document.getElementById(`client-object-${focusObjectId}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      })
    }, 80)
    return () => window.clearTimeout(t)
  }, [focusObjectId, active, client?.id])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const list = await api.users.list()
        if (!cancelled) {
          setForemanUsers(list.filter((u) => u.active && u.role === 'foreman'))
        }
      } catch {
        if (!cancelled) setForemanUsers([])
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  /** Wizard «Добавить объект»: create once, focus, strip flag from URL. */
  useEffect(() => {
    if (!wantAddObject || !id || !client) return
    const guardKey = `samostroy:wizardAddObject:${id}:${returnTo}`
    if (addObjectHandled.current === guardKey || sessionStorage.getItem(guardKey)) {
      addObjectHandled.current = guardKey
      if (searchParams.get('addObject') === '1') {
        const next = new URLSearchParams(searchParams)
        next.delete('addObject')
        navigate(`/clients/${id}/objects?${next.toString()}`, { replace: true })
      }
      return
    }
    addObjectHandled.current = guardKey
    sessionStorage.setItem(guardKey, '1')
    const o: ClientObject = {
      id: `obj-${Date.now()}`,
      address: '',
      title: 'Новый объект',
      contractNumber: '',
      areaM2: 0,
      startDate: '',
      inWork: false,
    }
    setClients((prev) =>
      prev.map((c) =>
        c.id === id
          ? { ...c, objects: [...c.objects, o], updatedAt: new Date().toISOString() }
          : c,
      ),
    )
    const next = new URLSearchParams(searchParams)
    next.delete('addObject')
    next.set('objectId', o.id)
    if (returnTo) next.set('returnTo', returnTo)
    navigate(`/clients/${id}/objects?${next.toString()}`, { replace: true })
    window.setTimeout(() => sessionStorage.removeItem(guardKey), 60_000)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one-shot add from wizard
  }, [wantAddObject, id, client?.id])

  const headerMeta = useMemo(() => {
    if (!client) return null
    return (
      <p className={`inline-flex max-w-full items-center gap-1.5 ${uiMutedCls}`}>
        {client.mobile ? (
          <PhoneActions phone={client.mobile} size="sm" active={client.messengers} />
        ) : (
          <span className="text-gray-400">нет телефона</span>
        )}
        {client.city ? <span className="truncate">· {client.city}</span> : null}
        {saveMsg ? (
          <span className="ml-1 shrink-0 text-xs font-medium text-emerald-600">{saveMsg}</span>
        ) : (
          <span className="ml-1 shrink-0 text-[11px] text-gray-400">автосохранение</span>
        )}
      </p>
    )
  }, [client, saveMsg])

  const headerActions = useMemo(() => {
    if (!client) return null
    return (
      <div className={`flex flex-wrap items-center justify-end gap-1.5 ${headerActionsGutterCls}`}>
        <span
          className={`${
            client.fizurlico === 'ur' ? btnSoftAmberCls : btnSoftPrimaryCls
          } ${cardChromeBtnCls}`}
        >
          {client.fizurlico === 'ur' ? 'Юрлицо' : 'Физлицо'}
        </span>
        {isOwner && (
          <button
            type="button"
            onClick={() => {
              if (!confirm(`Удалить клиента «${client.name || 'без имени'}» безвозвратно?`)) return
              deleteClient(client.id)
              navigate('/clients')
            }}
            className={`${btnDangerCls} ${cardChromeBtnCls}`}
          >
            Удалить
          </button>
        )}
      </div>
    )
  }, [client, isOwner, navigate])

  usePageHeaderMeta(headerMeta)
  usePageHeaderActions(headerActions)

  useEffect(() => {
    document.title = client ? `${client.name || 'Клиент'} — СамоСтрой` : 'Клиент — СамоСтрой'
  }, [client])

  useEffect(() => {
    saveClients(clients)
    if (skipAutosaveMsg.current) {
      skipAutosaveMsg.current = false
      return
    }
    setSaveMsg('Сохранено')
    if (saveMsgTimer.current != null) window.clearTimeout(saveMsgTimer.current)
    saveMsgTimer.current = window.setTimeout(() => setSaveMsg(''), 2000)
    return () => {
      if (saveMsgTimer.current != null) window.clearTimeout(saveMsgTimer.current)
    }
  }, [clients])

  if (!id) return <Navigate to="/clients" replace />
  if (!client) {
    return (
      <Panel>
        <p className={uiBodyCls}>Клиент не найден.</p>
        <Link to="/clients" className="mt-3 inline-block text-xs font-medium text-blue-700 hover:underline">
          ← К реестру
        </Link>
      </Panel>
    )
  }

  if (!canViewClient(user, client)) {
    return <Navigate to="/clients" replace />
  }

  if (!section || !CLIENT_SECTIONS.some((s) => s.id === section)) {
    return <Navigate to={`/clients/${id}/main`} replace />
  }

  // Мастер документов шлёт objectId на /main — открываем вкладку Объекты
  if (focusObjectId && active === 'main') {
    const qs = searchParams.toString()
    return <Navigate to={`/clients/${id}/objects${qs ? `?${qs}` : ''}`} replace />
  }

  function patch(p: Partial<ClientCard>) {
    setClients((prev) =>
      prev.map((c) =>
        c.id === client!.id ? { ...c, ...p, updatedAt: new Date().toISOString() } : c,
      ),
    )
  }

  function patchObject(objId: string, p: Partial<ClientObject>) {
    if (!client) return
    const objects = client.objects.map((o) => (o.id === objId ? { ...o, ...p } : o))
    patch({ objects })
  }

  function addObject() {
    if (!client) return
    const o: ClientObject = {
      id: `obj-${Date.now()}`,
      address: '',
      title: 'Новый объект',
      contractNumber: '',
      areaM2: 0,
      startDate: '',
      inWork: false,
    }
    patch({ objects: [...client.objects, o] })
  }

  function removeObject(objId: string) {
    if (!client) return
    patch({ objects: client.objects.filter((o) => o.id !== objId) })
  }

  function goSection(sid: ClientSection) {
    const qs = searchParams.toString()
    navigate(`/clients/${id}/${sid}${qs ? `?${qs}` : ''}`)
  }

  return (
    <div className="space-y-2">
      {returnHref && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs text-sky-950">
          <span>
            {focusObjectId
              ? 'Заполните адрес (и площадь) объекта, затем вернитесь к документу.'
              : 'После правок можно вернуться к заполнению документа.'}
          </span>
          <Link to={returnHref} className={btnSoftPrimaryCls}>
            Сохранить и вернуться к заполнению документа
          </Link>
        </div>
      )}

      {/* Section tabs — scroll on narrow screens; equal grow from sm */}
      <div className="-mx-1 overflow-x-auto px-1">
        <div className="flex w-full min-w-max gap-0.5 rounded-lg border border-gray-200 bg-white p-0.5 sm:min-w-0">
          {CLIENT_SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => goSection(s.id)}
              className={`${tabBtnCls(active === s.id)} shrink-0 sm:shrink`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      <div className={shellCls}>
        {active === 'main' && (
          <>
            <Section title="Основное">
              <div className="grid grid-cols-1 gap-x-3 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
                <Field label="Статус">
                  <select
                    className={inputCls}
                    value={client.fizurlico}
                    onChange={(e) => patch({ fizurlico: e.target.value as 'fiz' | 'ur' })}
                  >
                    <option value="fiz">Физлицо</option>
                    <option value="ur">Юрлицо</option>
                  </select>
                </Field>
                <Field label="Тег">
                  <input
                    className={inputCls}
                    value={client.tag}
                    onChange={(e) => patch({ tag: e.target.value })}
                  />
                </Field>
                <Field label="ФИО / Организация" className="sm:col-span-2 lg:col-span-1">
                  <input
                    className={inputCls}
                    value={client.name}
                    onChange={(e) => patch({ name: e.target.value })}
                  />
                </Field>
                <Field label="Город">
                  <input
                    className={inputCls}
                    value={client.city}
                    onChange={(e) => patch({ city: e.target.value })}
                  />
                </Field>
              </div>
            </Section>

            <Section title="Связь">
              <div className="grid grid-cols-1 gap-x-3 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
                <Field label="Email">
                  <input
                    className={inputCls}
                    value={client.email}
                    onChange={(e) => patch({ email: e.target.value })}
                  />
                </Field>
                <Field label="Мобильный">
                  <input
                    className={`${inputCls} tabular-nums`}
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="+7 (999) 123-45-67"
                    value={client.mobile}
                    onChange={(e) => patch({ mobile: formatRuPhone(e.target.value) })}
                  />
                </Field>
                <Field label="Мобильный доп.">
                  <input
                    className={`${inputCls} tabular-nums`}
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="+7 (999) 123-45-67"
                    value={client.mobile2}
                    onChange={(e) => patch({ mobile2: formatRuPhone(e.target.value) })}
                  />
                </Field>
                <Field label="Мессенджеры" className="sm:col-span-2 lg:col-span-3">
                  <div className="flex flex-wrap gap-x-4 gap-y-1.5 pt-1">
                    {(
                      [
                        { key: 'whatsapp' as const, label: 'WhatsApp' },
                        { key: 'telegram' as const, label: 'Telegram' },
                        { key: 'max' as const, label: 'MAX' },
                      ] as const
                    ).map(({ key, label }) => {
                      const on = Boolean(client.messengers?.[key])
                      return (
                        <label
                          key={key}
                          className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-gray-800"
                        >
                          <input
                            type="checkbox"
                            className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                            checked={on}
                            onChange={(e) =>
                              patch({
                                messengers: {
                                  ...client.messengers,
                                  [key]: e.target.checked,
                                },
                              })
                            }
                          />
                          {label}
                        </label>
                      )
                    })}
                  </div>
                  <p className="mt-1.5 text-[11px] leading-snug text-gray-400">
                    Отметьте, чем клиент реально пользуется — иконки в списке и Контроле подсветятся.
                  </p>
                </Field>
              </div>
            </Section>

            <Section title="Источник">
              <div className="grid grid-cols-1 gap-x-3 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
                <Field label="Канал привлечения">
                  <select
                    className={inputCls}
                    value={client.channel}
                    onChange={(e) => patch({ channel: e.target.value, source: e.target.value })}
                  >
                    <option value="">— не указан —</option>
                    {CHANNEL_OPTIONS.map((ch) => (
                      <option key={ch} value={ch}>
                        {ch}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Источник (доп.)">
                  <input
                    className={inputCls}
                    value={client.source}
                    onChange={(e) => patch({ source: e.target.value })}
                  />
                </Field>
                <Field label="Ссылка на AmoCRM" className="sm:col-span-2 lg:col-span-1">
                  <div className="flex gap-2">
                    <input
                      className={inputCls}
                      placeholder="https://…"
                      value={client.amo_link}
                      onChange={(e) => patch({ amo_link: e.target.value })}
                    />
                    {(() => {
                      const raw = client.amo_link.trim()
                      if (!raw) return null
                      const href = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
                      return (
                        <a
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`shrink-0 ${btnSecondaryCls}`}
                          onClick={(e) => e.stopPropagation()}
                        >
                          Открыть
                        </a>
                      )
                    })()}
                  </div>
                </Field>
              </div>
            </Section>
          </>
        )}

        {active === 'passport' && (
          <>
            <Section title="Паспортные данные">
              <div className="grid grid-cols-1 gap-x-3 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
                <Field label="Дата рождения">
                  <input
                    type="date"
                    className={inputCls}
                    value={client.dob}
                    onChange={(e) => patch({ dob: e.target.value })}
                  />
                </Field>
                <Field label="Место рождения" className="sm:col-span-2">
                  <input
                    className={inputCls}
                    value={client.pob}
                    onChange={(e) => patch({ pob: e.target.value })}
                  />
                </Field>
                <Field label="Тип паспорта">
                  <input
                    className={inputCls}
                    value={client.type_passport}
                    onChange={(e) => patch({ type_passport: e.target.value })}
                  />
                </Field>
                <Field label="Номер паспорта">
                  <input
                    className={inputCls}
                    value={client.passport_number}
                    onChange={(e) => patch({ passport_number: e.target.value })}
                  />
                </Field>
                <Field label="Паспорт выдан" className="sm:col-span-2 lg:col-span-1">
                  <input
                    className={inputCls}
                    value={client.passport_issued}
                    onChange={(e) => patch({ passport_issued: e.target.value })}
                  />
                </Field>
                <Field label="Дата выдачи">
                  <input
                    type="date"
                    className={inputCls}
                    value={client.passport_date_issued}
                    onChange={(e) => patch({ passport_date_issued: e.target.value })}
                  />
                </Field>
                <Field label="Код подразделения">
                  <input
                    className={inputCls}
                    value={client.passport_code ?? ''}
                    onChange={(e) => patch({ passport_code: e.target.value })}
                  />
                </Field>
                <Field label="Адрес регистрации" className="sm:col-span-2 lg:col-span-3">
                  <input
                    className={inputCls}
                    value={client.address}
                    onChange={(e) => patch({ address: e.target.value })}
                  />
                </Field>
              </div>
            </Section>
            <Section title="Сканы">
              <div className="grid grid-cols-1 gap-x-3 gap-y-2 sm:grid-cols-2">
                <ScanAttachField
                  label="Скан: паспорт"
                  clientId={client.id}
                  kind="passport"
                  raw={client.files_1}
                  onChange={(files_1) => patch({ files_1 })}
                />
                <ScanAttachField
                  label="Скан: прописка"
                  clientId={client.id}
                  kind="registration"
                  raw={client.files_2}
                  onChange={(files_2) => patch({ files_2 })}
                />
              </div>
              <p className="text-[10px] text-gray-400">
                JPG/PNG/PDF до {formatBytes(MAX_CLIENT_SCAN_BYTES)}. Файлы — на диске API при
                доступном сервере; в карточке только метаданные (не BLOB в Postgres).
              </p>
            </Section>
          </>
        )}

        {active === 'legal' && (
          <>
            {client.fizurlico !== 'ur' && (
              <p className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800">
                Сейчас «Физлицо». Для реквизитов организации переключите статус на «Юрлицо» во
                вкладке «Контакты».
              </p>
            )}
            <Section title="Представитель">
              <div className="grid grid-cols-1 gap-x-3 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
                <Field label="В лице">
                  <input
                    className={inputCls}
                    value={client.lico}
                    onChange={(e) => patch({ lico: e.target.value })}
                  />
                </Field>
                <Field label="На основании">
                  <input
                    className={inputCls}
                    value={client.osnovanie}
                    onChange={(e) => patch({ osnovanie: e.target.value })}
                  />
                </Field>
                <Field label="Подписант">
                  <input
                    className={inputCls}
                    value={client.podpisant}
                    onChange={(e) => patch({ podpisant: e.target.value })}
                  />
                </Field>
                <Field label="Юр. адрес" className="sm:col-span-2 lg:col-span-3">
                  <input
                    className={inputCls}
                    value={client.address_ur}
                    onChange={(e) => patch({ address_ur: e.target.value })}
                  />
                </Field>
              </div>
            </Section>
            <Section title="Реквизиты">
              <div className="grid grid-cols-1 gap-x-3 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
                <Field label="ИНН">
                  <input
                    className={inputCls}
                    value={client.inn}
                    onChange={(e) => patch({ inn: e.target.value })}
                  />
                </Field>
                <Field label="КПП">
                  <input
                    className={inputCls}
                    value={client.kpp}
                    onChange={(e) => patch({ kpp: e.target.value })}
                  />
                </Field>
                <Field label="Банк" className="sm:col-span-2 lg:col-span-1">
                  <input
                    className={inputCls}
                    value={client.bank}
                    onChange={(e) => patch({ bank: e.target.value })}
                  />
                </Field>
                <Field label="БИК">
                  <input
                    className={inputCls}
                    value={client.bik}
                    onChange={(e) => patch({ bik: e.target.value })}
                  />
                </Field>
                <Field label="Р/с">
                  <input
                    className={inputCls}
                    value={client.rs}
                    onChange={(e) => patch({ rs: e.target.value })}
                  />
                </Field>
                <Field label="К/с">
                  <input
                    className={inputCls}
                    value={client.ks}
                    onChange={(e) => patch({ ks: e.target.value })}
                  />
                </Field>
              </div>
            </Section>
          </>
        )}

        {active === 'objects' && (
          <Section
            title="Объекты"
            action={
              <button
                type="button"
                onClick={addObject}
                className={`${btnSecondaryCls} ${cardChromeBtnCls}`}
              >
                + Объект
              </button>
            }
          >
            {client.objects.length === 0 ? (
              <p className="text-xs text-amber-800">
                Нет объектов — добавьте точный адрес (улица, дом, квартира) для контроля и
                документов.
              </p>
            ) : (
              <div className="divide-y divide-gray-100">
                {client.objects.map((o, idx) => (
                  <div
                    key={o.id}
                    id={`client-object-${o.id}`}
                    className={`py-3 first:pt-0 last:pb-0 ${
                      focusObjectId === o.id
                        ? 'rounded-md border border-sky-200 bg-sky-50 ring-1 ring-sky-200'
                        : ''
                    }`}
                  >
                    <div className="mb-2 flex min-h-8 flex-wrap items-center justify-between gap-2">
                      <p className="min-w-0 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                        Объект {idx + 1}
                        {o.inWork ? (
                          <span className="ml-2 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold normal-case tracking-normal text-emerald-800">
                            в работе
                          </span>
                        ) : null}
                      </p>
                      <button
                        type="button"
                        onClick={() => removeObject(o.id)}
                        className={`${btnDangerCls} ${cardChromeBtnCls}`}
                      >
                        Удалить
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-x-3 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
                      <Field label="Точный адрес" className="sm:col-span-2 lg:col-span-3">
                        <input
                          className={inputCls}
                          placeholder="Улица, дом, кв."
                          title="Адрес объекта для контроля и договоров"
                          value={o.address}
                          onChange={(e) => {
                            const v = e.target.value
                            patchObject(o.id, {
                              address: v,
                              title: o.title === o.address || !o.title ? v : o.title,
                            })
                          }}
                        />
                      </Field>
                      <Field label="Название (ЖК / объект)">
                        <input
                          className={inputCls}
                          placeholder="ЖК / объект"
                          value={o.title}
                          onChange={(e) => patchObject(o.id, { title: e.target.value })}
                        />
                      </Field>
                      <Field label="Договор №">
                        <input
                          className={`${inputCls} cursor-default bg-gray-50 text-gray-700`}
                          placeholder="—"
                          value={o.contractNumber || ''}
                          readOnly
                          disabled
                          title="Номер появляется после выпуска договора в мастере документов"
                        />
                        <span className="mt-0.5 block text-[11px] leading-snug text-gray-400">
                          Появится после выпуска договора в мастере
                        </span>
                      </Field>
                      <Field label="Площадь, м²">
                        <input
                          type="number"
                          min={0}
                          step="0.1"
                          className={inputCls}
                          placeholder="0"
                          title="Площадь — подставляется в договоры и смету"
                          value={o.areaM2 || ''}
                          onChange={(e) =>
                            patchObject(o.id, { areaM2: Number(e.target.value) || 0 })
                          }
                        />
                      </Field>
                      <Field label="Дата начала">
                        <SoftDatePicker
                          className={inputCls}
                          value={o.startDate || ''}
                          aria-label="Дата начала"
                          allowClear
                          onChange={(startDate) => patchObject(o.id, { startDate })}
                        />
                      </Field>
                      <Field label="Статус">
                        <label className="mt-1.5 inline-flex cursor-pointer items-center gap-2 text-xs text-gray-800">
                          <input
                            type="checkbox"
                            className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                            checked={Boolean(o.inWork)}
                            onChange={(e) => patchObject(o.id, { inWork: e.target.checked })}
                          />
                          В работе
                        </label>
                      </Field>
                      <Field label="Прораб на объекте" className="sm:col-span-2 lg:col-span-1">
                        {canAssignObjectForeman(user, client) ? (
                          <select
                            className={`${inputCls} border-violet-100 bg-violet-50/70 text-violet-950`}
                            value={o.foremanUserId || ''}
                            title="Учётка прораба для Контроля и ссылки отчёта"
                            onChange={(e) => {
                              const fid = e.target.value || undefined
                              const named = foremanUsers.find((u) => u.id === fid)
                              const objects = client.objects.map((row) =>
                                row.id === o.id ? { ...row, foremanUserId: fid } : row,
                              )
                              patch({
                                objects,
                                ...(named?.name ? { prorab: named.name } : {}),
                              })
                            }}
                          >
                            <option value="">Не назначен</option>
                            {foremanUsers.map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name || u.login}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            className={`${inputCls} cursor-default bg-gray-50 text-gray-700`}
                            readOnly
                            disabled
                            value={
                              foremanUsers.find((u) => u.id === o.foremanUserId)?.name ||
                              (o.foremanUserId ? 'Назначен' : 'Не назначен')
                            }
                          />
                        )}
                        <span className="mt-0.5 block text-[11px] leading-snug text-violet-700/70">
                          Без назначения объект скрыт у всех прорабов в Контроле
                        </span>
                      </Field>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Section>
        )}

        {active === 'team' && (
          <Section title="Роли на проекте">
            <div className="grid grid-cols-1 gap-x-3 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Менеджер">
                <input
                  className={inputCls}
                  value={client.manager}
                  onChange={(e) => patch({ manager: e.target.value })}
                />
              </Field>
              <Field label="Дизайнер">
                <input
                  className={inputCls}
                  value={client.designer}
                  onChange={(e) => patch({ designer: e.target.value })}
                />
              </Field>
              <Field label="Комплектатор">
                <input
                  className={inputCls}
                  value={client.picker}
                  onChange={(e) => patch({ picker: e.target.value })}
                />
              </Field>
              <Field label="Прораб">
                <input
                  className={inputCls}
                  value={client.prorab}
                  onChange={(e) => patch({ prorab: e.target.value })}
                />
              </Field>
              <Field label="ОТК">
                <input
                  className={inputCls}
                  value={client.otk}
                  onChange={(e) => patch({ otk: e.target.value })}
                />
              </Field>
            </div>
          </Section>
        )}

        {active === 'docs' && (
          <>
            <Section title="Номера договоров">
              <div className="grid grid-cols-1 gap-x-3 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
                <Field label="Договор дизайн">
                  <input
                    className={`${inputCls} cursor-default bg-gray-50 text-gray-700`}
                    value={client.dogovor_design || ''}
                    placeholder="—"
                    readOnly
                    disabled
                    title="Появится после выпуска в мастере"
                  />
                  <span className="mt-0.5 block text-[11px] leading-snug text-gray-400">
                    Появится после выпуска в мастере
                  </span>
                </Field>
                <Field label="Смета">
                  <input
                    className={`${inputCls} cursor-default bg-gray-50 text-gray-700`}
                    value={client.smeta || ''}
                    placeholder="—"
                    readOnly
                    disabled
                    title="Появится после выпуска в мастере"
                  />
                  <span className="mt-0.5 block text-[11px] leading-snug text-gray-400">
                    Появится после выпуска в мастере
                  </span>
                </Field>
                <Field label="Договор отделка">
                  <input
                    className={`${inputCls} cursor-default bg-gray-50 text-gray-700`}
                    value={client.dogovor_otdelka || ''}
                    placeholder="—"
                    readOnly
                    disabled
                    title="Появится после выпуска в мастере"
                  />
                  <span className="mt-0.5 block text-[11px] leading-snug text-gray-400">
                    Появится после выпуска в мастере
                  </span>
                </Field>
              </div>
            </Section>

            <Section
              title="Выпущенные документы"
              action={
                <Link
                  to="/documents"
                  className="text-xs font-medium text-blue-700 hover:underline"
                >
                  Хаб документов →
                </Link>
              }
            >
              {client.objects.length === 0 ? (
                <p className="text-xs text-amber-800">Нет объектов — некуда привязать документы.</p>
              ) : (
                <div className="divide-y divide-gray-100">
                  {client.objects.map((o) => {
                    const docs = listIssuedDocs({ clientId: client.id, objectId: o.id })
                    return (
                      <div key={o.id} className="py-2 first:pt-0 last:pb-0">
                        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs font-medium text-gray-900">
                            {o.address || o.title || 'Объект'}
                            {o.contractNumber ? (
                              <span className="ml-1 text-[11px] font-normal text-gray-500">
                                · дог. {o.contractNumber}
                              </span>
                            ) : null}
                          </p>
                          <Link
                            to={`/documents?clientId=${client.id}&objectId=${o.id}`}
                            className="text-[11px] font-medium text-blue-700 hover:underline"
                          >
                            Реестр →
                          </Link>
                        </div>
                        {docs.length === 0 ? (
                          <p className="text-xs text-gray-500">
                            Документов пока нет — появятся после выпуска в мастере для этого
                            объекта
                          </p>
                        ) : (
                          <ul className="space-y-0.5 text-xs">
                            {docs.map((d) => {
                              const selected = cardDocId === d.id
                              return (
                                <li key={d.id}>
                                  <button
                                    type="button"
                                    className={`${docRowCls(selected)} w-full`}
                                    aria-pressed={selected}
                                    onClick={() => setCardDocId(d.id)}
                                  >
                                    <span className="font-medium">
                                      {kindLabel(d.kind)}
                                      {d.contractNumber ? ` № ${d.contractNumber}` : ''}
                                      {d.actStageNumber != null
                                        ? ` · этап ${d.actStageNumber}`
                                        : ''}
                                    </span>
                                    <span
                                      className={`rounded-md px-1.5 py-0.5 text-[11px] ${
                                        selected
                                          ? 'border border-sky-200 bg-sky-50 text-sky-800'
                                          : 'bg-gray-50 text-gray-600'
                                      }`}
                                    >
                                      {statusLabel(d.status)}
                                    </span>
                                  </button>
                                </li>
                              )
                            })}
                          </ul>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </Section>
          </>
        )}
      </div>

      {cardDocId ? (
        <DocCardModal docId={cardDocId} onClose={() => setCardDocId('')} />
      ) : null}
    </div>
  )
}
