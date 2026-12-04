import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { RiArrowLeftSLine, RiArrowRightSLine, RiQuestionLine } from '@remixicon/react'
import {
  loadClients,
  matchClientSearch,
  type ClientCard,
  type ClientObject,
} from '../../lib/clients'
import {
  datesWithReports,
  getOrCreateControlLink,
  hydrateReportsForToken,
  loadControlSelection,
  REPORTS_CHANGED_EVENT,
  saveControlSelection,
  todayIso,
  type ControlLink,
} from '../../lib/objectReports'
import { runDeadlineNotify } from '../../lib/deadlineNotify'
import {
  currentWeekSatFri,
  fullWeekSatFri,
  loadControlPeriod,
  saveControlPeriod,
  shiftWeekSatFri,
} from '../../lib/weekRange'
import { listIssuedDocs } from '../../lib/docRegistry'
import { logDocs } from '../../lib/docsIssueLog'
import { useAuth } from '../../contexts/AuthContext'
import {
  btnSecondaryCls,
  btnSoftPrimaryCls,
} from '../documents/docUi'
import { SoftDatePicker } from '../ui/SoftDatePicker'
import { PhoneActions } from '../ui/PhoneActions'

function controlReportPath(token: string, date: string) {
  return `/control/report/${token}?date=${encodeURIComponent(date)}`
}

function isoDot(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  return m ? `${m[3]}.${m[2]}.${m[1]}` : iso
}

function normalizeContractNum(s: string): string {
  return s.replace(/[№#\s]/g, '').toLowerCase()
}

/** Дата договора ремонта (docDate) для объекта; иначе undefined. */
function repairContractDocDate(
  clientId: string,
  objectId: string,
  contractNumber?: string,
): string | undefined {
  const docs = listIssuedDocs({ kind: 'repair', clientId, objectId })
  if (docs.length === 0) return undefined
  const wanted = contractNumber ? normalizeContractNum(contractNumber) : ''
  const statusRank = (st: string) => (st === 'agreed' ? 2 : st === 'issued' ? 1 : 0)
  const sorted = [...docs].sort((a, b) => {
    const aMatch =
      wanted && a.contractNumber && normalizeContractNum(a.contractNumber) === wanted ? 1 : 0
    const bMatch =
      wanted && b.contractNumber && normalizeContractNum(b.contractNumber) === wanted ? 1 : 0
    if (aMatch !== bMatch) return bMatch - aMatch
    const sr = statusRank(b.status) - statusRank(a.status)
    if (sr !== 0) return sr
    return (b.docDate ? 1 : 0) - (a.docDate ? 1 : 0)
  })
  const best = sorted[0]
  const raw = (best.docDate || best.createdAt || '').slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : undefined
}

/** Выпущенные договоры ремонта клиента — SoT для карусели Контроля. */
function issuedRepairDocs(clientId: string) {
  return listIssuedDocs({ kind: 'repair', clientId })
}

/**
 * Клиент в карусели «в работе»: ≥1 документ kind=repair в issued_docs.
 * Карточка (dogovor_otdelka / mock inWork) сама по себе не даёт попасть в список.
 */
function clientHasIssuedRepair(client: ClientCard): boolean {
  return issuedRepairDocs(client.id).length > 0
}

/**
 * Объекты клиента для Контроля: только привязанные к repair-докам в реестре.
 * Среди них предпочитаем inWork; если таких нет — всё равно показываем
 * registry-linked (не выдумываем объекты из mock-договоров на карточке).
 */
function repairRegistryObjects(client: ClientCard): ClientObject[] {
  const docs = issuedRepairDocs(client.id)
  if (docs.length === 0) return []
  const objectIds = new Set(docs.map((d) => d.objectId).filter(Boolean))
  const linked = (client.objects ?? []).filter((o) => objectIds.has(o.id))
  const inWork = linked.filter((o) => o.inWork)
  return inWork.length > 0 ? inWork : linked
}

/**
 * Footprint ячейки дня в режиме lg (1–2 месяца): высота / радиус / кегль.
 * В сетке день — `w-full`; легенда — та же высота + min-w под текст («будущее»).
 */
const dayCellLgFootprintCls =
  'h-10 sm:h-9 rounded text-sm sm:text-base font-semibold tabular-nums leading-none'

/** Легенда: тот же footprint, что день; min-w = высота ячейки, шире по тексту. */
const dayLegendChipCls = `inline-flex min-w-10 items-center justify-center px-1 sm:min-w-9 ${dayCellLgFootprintCls}`

/** Дата договора: docDate ремонта, иначе startDate объекта. */
function objectContractDateIso(o: ClientObject, clientId?: string): string | undefined {
  if (clientId) {
    const fromDoc = repairContractDocDate(clientId, o.id, o.contractNumber)
    if (fromDoc) return fromDoc
  }
  if (o.startDate && /^\d{4}-\d{2}-\d{2}/.test(o.startDate)) {
    return o.startDate.slice(0, 10)
  }
  return undefined
}

/** Адрес / название объекта для шапки и чипов. */
function objectDisplayLabel(o: ClientObject): string {
  return (o.address || o.title || 'Объект').trim() || 'Объект'
}

/** Мета договора: «дог. №… от ДД.ММ.ГГГГ · …» (без названия объекта). */
function formatObjectContractMeta(o: ClientObject, clientId?: string): string {
  const raw = (o.contractNumber || '').trim()
  const workStatus = o.inWork ? 'в работе' : 'не в работе'
  const dateIso = objectContractDateIso(o, clientId)
  const datePart = dateIso ? ` от ${isoDot(dateIso)}` : ''

  if (!raw) return `без договора${datePart} · ${workStatus}`

  // «№1002 Реализован» / «1002» / «№1002»
  const m = raw.match(/^(№?\s*[\dA-Za-zА-Яа-я\-]+)\s*(.*)$/u)
  if (m) {
    const numPart = m[1].replace(/\s+/g, '')
    const num = numPart.startsWith('№') ? numPart : `№${numPart}`
    const rest = (m[2] || '').trim()
    return `дог. ${num}${datePart} · ${rest || workStatus}`
  }
  return `дог. ${raw}${datePart} · ${workStatus}`
}
type DayCell = { date: string; hasReport: boolean; future: boolean; today: boolean }

function buildMonth(year: number, month: number, reported: Set<string>): DayCell[] {
  const count = new Date(year, month + 1, 0).getDate()
  const today = new Date()
  const today0 = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const todayStr = todayIso()

  return Array.from({ length: count }, (_, i) => {
    const d = i + 1
    const date = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    const dayDate = new Date(year, month, d)
    const future = dayDate > today0
    const isToday = date === todayStr
    const hasReport = reported.has(date)
    return { date, hasReport, future, today: isToday }
  })
}

function monthName(month: number) {
  return new Date(2000, month, 1).toLocaleString('ru-RU', { month: 'long' })
}

/**
 * Пара месяцев для года просмотра.
 * С якорем договора: месяц договора + следующий (не целый месяц до договора).
 * Без якоря в текущем году: прошлый + текущий календарный (−1/+0).
 * Прошлые годы: все 12. Годы после текущего — пусто.
 */
function monthsForViewYear(
  viewYear: number,
  contractIso?: string,
): { year: number; month: number }[] {
  const now = new Date()
  const cy = now.getFullYear()
  if (viewYear > cy) return []

  let anchorY: number | undefined
  let anchorM: number | undefined
  if (contractIso && /^\d{4}-\d{2}-\d{2}/.test(contractIso)) {
    anchorY = Number(contractIso.slice(0, 4))
    anchorM = Number(contractIso.slice(5, 7)) - 1
    if (!(anchorY >= 2000 && anchorM >= 0 && anchorM <= 11)) {
      anchorY = undefined
      anchorM = undefined
    }
  }

  const pairFrom = (y: number, m: number) => {
    const left = { year: y, month: m }
    const right = m === 11 ? { year: y + 1, month: 0 } : { year: y, month: m + 1 }
    return [left, right]
  }

  if (anchorY != null && anchorM != null && viewYear === anchorY) {
    return pairFrom(anchorY, anchorM)
  }

  if (viewYear < cy) {
    return Array.from({ length: 12 }, (_, m) => ({ year: viewYear, month: m }))
  }

  // Текущий календарный год без якоря (или якорь в другом году): «сегодня −1 / сегодня»
  const cm = now.getMonth()
  const prev = cm === 0 ? { year: cy - 1, month: 11 } : { year: cy, month: cm - 1 }
  return [prev, { year: cy, month: cm }]
}

/**
 * Прораб видит клиентов, где `client.prorab` совпадает с именем или логином
 * текущего пользователя (подстрока, без регистра). Пустой prorab — не свой.
 */
function clientMatchesForeman(
  client: ClientCard,
  user: { name?: string; login?: string } | null | undefined,
): boolean {
  const prorab = (client.prorab || '').trim().toLowerCase()
  if (!prorab || !user) return false
  const name = (user.name || '').trim().toLowerCase()
  const login = (user.login || '').trim().toLowerCase()
  const hit = (needle: string) =>
    Boolean(needle) && (prorab === needle || prorab.includes(needle) || needle.includes(prorab))
  return hit(name) || hit(login)
}

const WEEKDAYS = ['п', 'в', 'с', 'ч', 'п', 'с', 'в']

function MiniMonth({
  year,
  month,
  reported,
  reportDate,
  onPick,
  size = 'sm',
  showYear = false,
}: {
  year: number
  month: number
  reported: Set<string>
  reportDate: string
  onPick: (date: string, future: boolean) => void
  /** sm — год (12 мес.), lg — два месяца на всю ширину */
  size?: 'sm' | 'lg'
  /** Показать год в заголовке (пара месяцев через границу года) */
  showYear?: boolean
}) {
  const days = useMemo(() => buildMonth(year, month, reported), [year, month, reported])
  const pad = (new Date(year, month, 1).getDay() + 6) % 7
  const large = size === 'lg'

  return (
    <div className="min-w-0">
      <p
        className={`text-center font-semibold capitalize leading-none text-gray-700 ${
          large ? 'mb-1.5 text-sm sm:text-base' : 'mb-0.5 text-[10px]'
        }`}
      >
        {monthName(month)}
        {showYear ? ` ${year}` : ''}
      </p>
      <div className={`grid grid-cols-7 ${large ? 'gap-0.5 sm:gap-1' : 'gap-px'}`}>
        {WEEKDAYS.map((d, i) => (
          <div
            key={`${d}-${i}`}
            className={`text-center leading-none text-gray-400 ${
              large ? 'pb-0.5 text-[10px] sm:text-xs' : 'text-[8px]'
            }`}
          >
            {d}
          </div>
        ))}
        {Array.from({ length: pad }).map((_, i) => (
          <div key={`pad-${i}`} />
        ))}
        {days.map((d) => {
          const dayNum = Number(d.date.slice(-2))
          // Pastel fills + soft borders (readable ink); future stays muted gray
          let cls = 'border border-transparent bg-gray-100 text-gray-400'
          if (!d.future) {
            cls = d.hasReport
              ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border border-rose-200 bg-rose-50 text-rose-800'
          }
          if (d.today) cls += large ? ' ring-2 ring-rose-300' : ' ring-1 ring-rose-300'
          if (d.date === reportDate) {
            cls += large
              ? ' outline outline-2 outline-rose-400'
              : ' outline outline-1 outline-rose-400'
          }
          return (
            <button
              key={d.date}
              type="button"
              title={d.date}
              onClick={() => onPick(d.date, d.future)}
              className={`flex w-full items-center justify-center ${
                large
                  ? dayCellLgFootprintCls
                  : 'h-4 rounded-[2px] text-[9px] font-semibold tabular-nums leading-none'
              } ${cls}`}
            >
              {dayNum}
            </button>
          )
        })}
      </div>
    </div>
  )
}

const inputCls =
  'block w-full rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-900 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500'

/** Единая панель обзора: период / клиент / объект */
const panelCls = 'rounded-lg border border-gray-200 bg-white p-2.5 shadow-sm'

const panelLabelCls = 'text-xs font-medium text-gray-500'

function ControlClientPickerModal({
  clients,
  selectedId,
  emptyMessage,
  onPick,
  onClose,
}: {
  clients: ClientCard[]
  selectedId: string
  emptyMessage: string
  onPick: (c: ClientCard) => void
  onClose: () => void
}) {
  const [q, setQ] = useState('')
  const filtered = useMemo(
    () => clients.filter((c) => matchClientSearch(c, q)),
    [clients, q],
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  function select(c: ClientCard) {
    onPick(c)
    onClose()
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="control-client-search-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-t-xl bg-white shadow-xl sm:rounded-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-gray-100 px-4 py-3">
          <div className="min-w-0">
            <h2 id="control-client-search-title" className="text-base font-semibold text-gray-900">
              Выбор клиента
            </h2>
            <p className="mt-0.5 text-[11px] leading-snug text-gray-400">
              В поиске — только клиенты с договором ремонта в реестре
            </p>
          </div>
          <button type="button" className={`shrink-0 ${btnSecondaryCls}`} onClick={onClose}>
            Закрыть
          </button>
        </div>
        <div className="space-y-2 px-4 py-3">
          <input
            className={inputCls}
            placeholder="ФИО или телефон…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            autoFocus
            autoComplete="off"
          />
          <p className="text-[11px] tabular-nums text-gray-400">
            {filtered.length} / {clients.length}
          </p>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto border-t border-gray-100 divide-y divide-gray-100">
          {filtered.length === 0 ? (
            <li className="px-4 py-6 text-center text-sm text-gray-500">
              <p>{emptyMessage}</p>
              {clients.length === 0 ? (
                <p className="mt-1.5 text-[11px] leading-snug text-gray-400">
                  Клиенты появятся здесь, когда по ним будет выпущен договор ремонта
                </p>
              ) : null}
            </li>
          ) : (
            filtered.map((c) => {
              const workCount = repairRegistryObjects(c).length
              const selected = selectedId === c.id
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => select(c)}
                    className={`flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm hover:bg-blue-50/70 ${
                      selected ? 'bg-blue-50' : ''
                    }`}
                  >
                    <span
                      className={`min-w-0 flex-1 truncate font-medium ${
                        selected ? 'text-blue-900' : 'text-gray-900'
                      }`}
                    >
                      {c.name || 'Без имени'}
                      {selected ? (
                        <span className="ml-2 text-[11px] font-normal text-blue-700">текущий</span>
                      ) : null}
                    </span>
                    <span className="shrink-0 rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-emerald-700">
                      {workCount} об.
                    </span>
                    <PhoneActions phone={c.mobile} showNumber size="sm" active={c.messengers} />
                  </button>
                </li>
              )
            })
          )}
        </ul>
      </div>
    </div>
  )
}

/** Link + report hydration for the focused object (header actions + calendar). */
function useObjectControlReports(
  client: ClientCard | null,
  object: ClientObject | null,
  tick: number,
  onBump: () => void,
) {
  const link: ControlLink | null = useMemo(() => {
    if (!client || !object) return null
    return getOrCreateControlLink({
      clientId: client.id,
      objectId: object.id,
      objectTitle: object.title || object.address,
      objectAddress: object.address,
    })
  }, [client, object])

  const token = link?.token ?? ''

  useEffect(() => {
    if (!token) return
    let cancelled = false
    ;(async () => {
      onBump()
      await hydrateReportsForToken(token)
      if (!cancelled) onBump()
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- bump is setState; token drives reload
  }, [token])

  useEffect(() => {
    if (!token) return
    const refresh = () => {
      onBump()
      void hydrateReportsForToken(token).then(onBump)
    }
    const onVis = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    const onReports = (ev: Event) => {
      const detail = (ev as CustomEvent<{ token?: string }>).detail
      if (!detail?.token || detail.token === token) onBump()
    }
    window.addEventListener('focus', refresh)
    window.addEventListener('pageshow', refresh)
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener(REPORTS_CHANGED_EVENT, onReports)
    return () => {
      window.removeEventListener('focus', refresh)
      window.removeEventListener('pageshow', refresh)
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener(REPORTS_CHANGED_EVENT, onReports)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  const reported = useMemo(() => {
    void tick
    if (!token) return new Set<string>()
    return datesWithReports(token)
  }, [token, tick])

  return { link, reported }
}

function ObjectCalendarSlide({
  objectId,
  linkToken,
  reported,
  viewYear,
  contractIso,
  reportDate,
  onReportDate,
}: {
  objectId: string
  linkToken: string
  reported: Set<string>
  viewYear: number
  contractIso?: string
  reportDate: string
  onReportDate: (date: string) => void
}) {
  const navigate = useNavigate()
  const calendarMonths = useMemo(
    () => monthsForViewYear(viewYear, contractIso),
    [viewYear, contractIso],
  )
  const large = calendarMonths.length <= 2
  const spansYears = calendarMonths.some((m) => m.year !== viewYear)

  return (
    <div className="overflow-visible">
      <div
        className={
          large
            ? 'grid w-full grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5'
            : 'grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6'
        }
      >
        {calendarMonths.map(({ year, month }) => (
          <MiniMonth
            key={`${objectId}-${year}-${month}`}
            year={year}
            month={month}
            reported={reported}
            reportDate={reportDate}
            size={large ? 'lg' : 'sm'}
            showYear={spansYears}
            onPick={(date, future) => {
              onReportDate(date)
              if (!future) navigate(controlReportPath(linkToken, date))
            }}
          />
        ))}
      </div>
    </div>
  )
}

export default function ObjectControlPage() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const isForeman = user?.role === 'foreman'
  const currentYear = new Date().getFullYear()
  const [clients] = useState<ClientCard[]>(() => loadClients())
  const [clientPickerOpen, setClientPickerOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const saved = loadControlSelection()
  const [clientId, setClientId] = useState(saved?.clientId ?? '')
  const [objectId, setObjectId] = useState(saved?.objectId ?? '')
  const [viewYear, setViewYear] = useState(currentYear)
  const [reportDate, setReportDate] = useState(todayIso())
  const [tick, setTick] = useState(0)
  const periodDefaults = loadControlPeriod() ?? currentWeekSatFri()
  const [periodFrom, setPeriodFrom] = useState(periodDefaults.from)
  const [periodTo, setPeriodTo] = useState(periodDefaults.to)
  const swipeRef = useRef<{ x: number; y: number } | null>(null)
  const clientSwipeRef = useRef<{ x: number; y: number } | null>(null)

  const bump = () => setTick((t) => t + 1)

  useEffect(() => {
    if (periodFrom && periodTo) saveControlPeriod(periodFrom, periodTo)
  }, [periodFrom, periodTo])

  function shiftPeriodWeek(delta: number) {
    const base = periodFrom || currentWeekSatFri().from
    const next = shiftWeekSatFri(base, delta)
    const today = todayIso()
    setPeriodFrom(next.from)
    setPeriodTo(next.to > today ? today : next.to)
  }

  /** Клиенты с ≥1 issued repair в реестре; у прораба — только свои. */
  const inWorkClients = useMemo(() => {
    const withRepair = clients.filter(clientHasIssuedRepair)
    const excluded = clients.length - withRepair.length
    if (excluded > 0) {
      const sample = clients
        .filter((c) => !clientHasIssuedRepair(c))
        .slice(0, 5)
        .map((c) => ({ id: c.id, name: c.name || '' }))
      logDocs('control.carousel.filter', {
        totalClients: clients.length,
        withIssuedRepair: withRepair.length,
        excluded,
        reason: 'no kind=repair in issued_docs registry',
        excludedSample: sample,
      })
    }
    if (!isForeman) return withRepair
    return withRepair.filter((c) => clientMatchesForeman(c, user))
  }, [clients, isForeman, user])

  function clientPickerEmptyMessage(): string {
    if (inWorkClients.length === 0) {
      return isForeman
        ? 'Нет объектов ремонта в реестре, закреплённых за вами (поле «Прораб» у клиента)'
        : 'Нет клиентов с выпущенным договором ремонта в реестре'
    }
    return 'Ничего не найдено — в списке только клиенты с договором ремонта'
  }

  const client = clients.find((c) => c.id === clientId) ?? null

  const clientSlideIndex = useMemo(() => {
    const i = inWorkClients.findIndex((c) => c.id === clientId)
    return i >= 0 ? i : 0
  }, [inWorkClients, clientId])

  const inWorkObjects: ClientObject[] = useMemo(
    () => (client ? repairRegistryObjects(client) : []),
    [client],
  )

  const slideIndex = useMemo(() => {
    const i = inWorkObjects.findIndex((o) => o.id === objectId)
    return i >= 0 ? i : 0
  }, [inWorkObjects, objectId])

  const focusedObject = inWorkObjects[slideIndex] ?? null
  const { link: focusedLink, reported: focusedReported } = useObjectControlReports(
    client,
    focusedObject,
    tick,
    bump,
  )
  const [copiedLink, setCopiedLink] = useState(false)
  const focusedContractMeta = focusedObject
    ? formatObjectContractMeta(focusedObject, client?.id)
    : ''
  const focusedContractIso = focusedObject
    ? objectContractDateIso(focusedObject, client?.id)
    : undefined

  useEffect(() => {
    setCopiedLink(false)
  }, [focusedObject?.id])

  /** При смене объекта якорим год календаря на год договора. */
  useEffect(() => {
    if (!focusedContractIso) return
    const y = Number(focusedContractIso.slice(0, 4))
    if (y >= 2000 && y <= currentYear) setViewYear(y)
  }, [focusedObject?.id, focusedContractIso, currentYear])

  async function copyForemanLink() {
    if (!focusedLink || typeof window === 'undefined') return
    const shareUrl = `${window.location.origin}${import.meta.env.BASE_URL.replace(/\/$/, '')}/report/${focusedLink.token}`
    await navigator.clipboard.writeText(shareUrl)
    setCopiedLink(true)
    window.setTimeout(() => setCopiedLink(false), 1500)
  }

  useEffect(() => {
    if (clientId && objectId) saveControlSelection({ clientId, objectId })
  }, [clientId, objectId])

  useEffect(() => {
    if (!client) return
    if (inWorkObjects.length === 0) {
      if (objectId) setObjectId('')
      return
    }
    if (!inWorkObjects.some((o) => o.id === objectId)) {
      setObjectId(inWorkObjects[0].id)
    }
  }, [client?.id, inWorkObjects, objectId])

  /** Вне фильтра (ремонт / прораб) — взять первого подходящего или очистить. */
  useEffect(() => {
    if (inWorkClients.length === 0) {
      if (clientId) {
        setClientId('')
        setObjectId('')
      }
      return
    }
    if (!clientId || !inWorkClients.some((c) => c.id === clientId)) {
      const first = inWorkClients[0]
      setClientId(first.id)
      const firstObj = repairRegistryObjects(first)[0]
      setObjectId(firstObj?.id ?? '')
    }
  }, [clientId, inWorkClients])

  function goYear(delta: number) {
    setViewYear((y) => {
      const next = y + delta
      if (next > currentYear) return currentYear
      return next
    })
  }

  function pickClient(c: ClientCard) {
    setClientId(c.id)
    const firstLinked = repairRegistryObjects(c)[0]
    setObjectId(firstLinked?.id ?? '')
  }

  function goClientSlide(delta: number) {
    if (inWorkClients.length === 0) return
    const next =
      (clientSlideIndex + delta + inWorkClients.length) % inWorkClients.length
    pickClient(inWorkClients[next])
  }

  function goSlide(delta: number) {
    if (inWorkObjects.length === 0) return
    const next = (slideIndex + delta + inWorkObjects.length) % inWorkObjects.length
    setObjectId(inWorkObjects[next].id)
  }

  function openPeriodReport() {
    let from = periodFrom
    let to = periodTo
    if (from > to) {
      const t = from
      from = to
      to = t
    }
    const qs = new URLSearchParams({ from, to, onlyInWork: '1' })
    navigate(`/control/period-report?${qs.toString()}`)
  }

  function openWeeklyPack() {
    if (!clientId || !focusedObject) return
    let from = periodFrom
    let to = periodTo
    if (!from || !to) {
      const week = fullWeekSatFri()
      from = week.from
      to = week.to
    } else if (from > to) {
      const t = from
      from = to
      to = t
    }
    const qs = new URLSearchParams({
      clientId,
      objectId: focusedObject.id,
      from,
      to,
    })
    navigate(`/control/weekly-pack?${qs.toString()}`)
  }

  function onCarouselTouchStart(e: React.TouchEvent) {
    const t = e.changedTouches[0]
    if (!t) return
    swipeRef.current = { x: t.clientX, y: t.clientY }
  }

  function onCarouselTouchEnd(e: React.TouchEvent) {
    const start = swipeRef.current
    swipeRef.current = null
    const t = e.changedTouches[0]
    if (!start || !t || inWorkObjects.length < 2) return
    const dx = t.clientX - start.x
    const dy = t.clientY - start.y
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.2) return
    goSlide(dx < 0 ? 1 : -1)
  }

  function onClientCarouselTouchStart(e: React.TouchEvent) {
    const t = e.changedTouches[0]
    if (!t) return
    clientSwipeRef.current = { x: t.clientX, y: t.clientY }
  }

  function onClientCarouselTouchEnd(e: React.TouchEvent) {
    const start = clientSwipeRef.current
    clientSwipeRef.current = null
    const t = e.changedTouches[0]
    if (!start || !t || inWorkClients.length < 2) return
    const dx = t.clientX - start.x
    const dy = t.clientY - start.y
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.2) return
    goClientSlide(dx < 0 ? 1 : -1)
  }

  useEffect(() => {
    document.title = 'Контроль объекта — СамоСтрой'
  }, [])

  useEffect(() => {
    void runDeadlineNotify({ withinDays: 3 }).catch(() => {
      /* ignore offline / missing channels */
    })
  }, [])

  const canGoForward = viewYear < currentYear
  const showPhoneSticky = !isForeman && Boolean(focusedObject)

  return (
    <div className={`space-y-3 ${showPhoneSticky ? 'pb-28 sm:pb-2' : 'pb-2'}`}>
      {!isForeman && (
        <div className={panelCls}>
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className={panelLabelCls}>Сводный · период</p>
            <button
              type="button"
              aria-label="Справка по периоду"
              aria-expanded={helpOpen}
              onClick={() => setHelpOpen((v) => !v)}
              className={`inline-flex h-7 w-7 items-center justify-center rounded-md border text-sm font-semibold ${
                helpOpen
                  ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                  : 'border-gray-300 bg-white text-gray-600 hover:bg-gray-50'
              }`}
            >
              <RiQuestionLine className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <div className="flex min-w-0 flex-1 flex-col rounded-md border border-gray-300 bg-white shadow-sm focus-within:border-sky-400 focus-within:ring-1 focus-within:ring-sky-400 sm:max-w-md sm:flex-row sm:items-stretch">
              <div
                className="flex min-w-0 flex-1 items-center border-b border-gray-200 px-2.5 py-1.5 sm:border-b-0 sm:border-r"
                title="Дата начала"
              >
                <SoftDatePicker
                  bare
                  title="Дата начала"
                  aria-label="Дата начала"
                  value={periodFrom}
                  max={todayIso()}
                  onChange={setPeriodFrom}
                />
              </div>
              <div
                className="flex min-w-0 flex-1 items-center px-2.5 py-1.5"
                title="Дата окончания"
              >
                <SoftDatePicker
                  bare
                  title="Дата окончания"
                  aria-label="Дата окончания"
                  value={periodTo}
                  max={todayIso()}
                  onChange={setPeriodTo}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap sm:items-center">
              <button
                type="button"
                onClick={() => shiftPeriodWeek(-1)}
                className={btnSecondaryCls}
                title="Предыдущая неделя сб→пт"
              >
                ← нед.
              </button>
              <button
                type="button"
                onClick={() => shiftPeriodWeek(1)}
                className={btnSecondaryCls}
                title="Следующая неделя сб→пт"
              >
                нед. →
              </button>
              <button
                type="button"
                onClick={openPeriodReport}
                disabled={!periodFrom || !periodTo}
                className={`${btnSoftPrimaryCls} col-span-1`}
              >
                Сводный
              </button>
              <button
                type="button"
                onClick={openWeeklyPack}
                disabled={!clientId || !focusedObject}
                className={btnSoftPrimaryCls}
                title={
                  !focusedObject
                    ? 'Выберите клиента и объект'
                    : `История ремонта · ${focusedObject.address || focusedObject.title}`
                }
              >
                История
              </button>
            </div>
          </div>

          {helpOpen ? (
            <p className="mt-2 text-[11px] leading-snug text-gray-500">
              Период сохраняется на устройстве. Сводный — все объекты «в работе»; История — только
              текущий слайд. «← нед.» / «нед. →» — сб→пт. Календарь: прошлый + текущий месяц.
            </p>
          ) : null}
        </div>
      )}

      <div className={panelCls}>
        <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-1">
          <p className={panelLabelCls}>
            Клиент · в работе
            {inWorkClients.length > 0 && client ? (
              <span className="ml-1 font-normal tabular-nums text-gray-400">
                · {clientSlideIndex + 1}/{inWorkClients.length}
              </span>
            ) : null}
            {isForeman ? (
              <span className="ml-1 font-normal text-gray-400">· ваши объекты</span>
            ) : null}
          </p>
        </div>

        {client ? (
          <div className="space-y-1.5">
            <div
              className={`relative touch-pan-y ${
                inWorkClients.length > 1 ? 'pl-11 pr-8 sm:pl-12 sm:pr-9' : ''
              }`}
              onTouchStart={onClientCarouselTouchStart}
              onTouchEnd={onClientCarouselTouchEnd}
            >
              {inWorkClients.length > 1 ? (
                <>
                  <button
                    type="button"
                    aria-label="Предыдущий клиент"
                    onClick={() => goClientSlide(-1)}
                    className="absolute left-0 top-1/2 z-10 -translate-y-1/2 rounded-md border border-gray-200 bg-white/95 p-1.5 shadow-sm hover:bg-white"
                  >
                    <RiArrowLeftSLine className="h-5 w-5 text-gray-700" />
                  </button>
                  <button
                    type="button"
                    aria-label="Следующий клиент"
                    onClick={() => goClientSlide(1)}
                    className="absolute right-0 top-1/2 z-10 -translate-y-1/2 rounded-md border border-gray-200 bg-white/95 p-1.5 shadow-sm hover:bg-white"
                  >
                    <RiArrowRightSLine className="h-5 w-5 text-gray-700" />
                  </button>
                </>
              ) : null}

              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <p className="min-w-0 truncate text-sm font-semibold text-gray-900">
                  {client.name || 'Без имени'}
                </p>
                {client.mobile ? (
                  <>
                    <span className="hidden text-gray-300 sm:inline" aria-hidden>
                      ·
                    </span>
                    <PhoneActions
                      phone={client.mobile}
                      showNumber
                      size="sm"
                      active={client.messengers}
                      className="min-w-0"
                    />
                  </>
                ) : null}
                <span
                  className="shrink-0 rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-emerald-700"
                  title="Объекты с договором ремонта в реестре"
                >
                  объекты: {inWorkObjects.length}
                </span>
                <button
                  type="button"
                  onClick={() => setClientPickerOpen(true)}
                  className={`ml-auto shrink-0 ${btnSecondaryCls}`}
                >
                  Изменить
                </button>
              </div>
            </div>

            {inWorkClients.length > 1 ? (
              <div className="flex items-center justify-center gap-1.5 pt-0.5">
                {inWorkClients.map((c) => (
                  <button
                    key={`client-dot-${c.id}`}
                    type="button"
                    aria-label={c.name || 'Клиент'}
                    aria-current={c.id === clientId ? 'true' : undefined}
                    onClick={() => pickClient(c)}
                    className={`h-2.5 rounded-full transition-all ${
                      c.id === clientId
                        ? 'w-5 bg-sky-400'
                        : 'w-2.5 bg-gray-300 hover:bg-gray-400'
                    }`}
                  />
                ))}
              </div>
            ) : null}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setClientPickerOpen(true)}
            className={`${btnSoftPrimaryCls} w-full border-dashed sm:w-auto sm:min-w-[12rem]`}
          >
            Выбрать клиента
          </button>
        )}
      </div>

      {clientPickerOpen ? (
        <ControlClientPickerModal
          clients={inWorkClients}
          selectedId={clientId}
          emptyMessage={clientPickerEmptyMessage()}
          onPick={pickClient}
          onClose={() => setClientPickerOpen(false)}
        />
      ) : null}

      {client && (
        <div className={`${panelCls} space-y-2`}>
          <p
            className={`min-w-0 max-w-full truncate ${panelLabelCls}`}
            title={
              focusedContractMeta
                ? `Объект · ${focusedContractMeta}`
                : 'Объект'
            }
          >
            Объект
            {focusedContractMeta ? (
              <span className="ml-1 font-normal text-gray-500">
                · {focusedContractMeta}
              </span>
            ) : null}
          </p>

          {/* Ряд над календарём: левая колонка = слайдер, правая = тулбар (как sm:grid-cols-2 у месяцев) */}
          <div className="grid w-full grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 sm:items-center">
            <div className="flex min-h-9 w-full min-w-0 items-center gap-1.5">
              {inWorkObjects.length === 0 ? (
                <div
                  className={`${btnSecondaryCls} max-w-full min-w-0 flex-1 cursor-default truncate border-dashed text-left text-gray-400`}
                  title="Нет объектов, привязанных к договору ремонта в реестре"
                >
                  Нет объектов по договорам ремонта в реестре
                  <Link
                    to={`/clients/${client.id}/main`}
                    className="ml-1 font-medium text-sky-700 hover:underline"
                  >
                    карточка →
                  </Link>
                </div>
              ) : (
                <>
                  {inWorkObjects.length > 1 ? (
                    <button
                      type="button"
                      aria-label="Предыдущий объект"
                      onClick={() => goSlide(-1)}
                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
                    >
                      <RiArrowLeftSLine className="h-5 w-5" />
                    </button>
                  ) : null}
                  {(() => {
                    const label = focusedObject
                      ? objectDisplayLabel(focusedObject)
                      : objectDisplayLabel(inWorkObjects[0])
                    return (
                      <div
                        className={`${btnSoftPrimaryCls} min-w-0 overflow-hidden ${
                          inWorkObjects.length > 1 ? 'flex-1' : 'max-w-full'
                        } cursor-default justify-start gap-1.5 text-left`}
                        title={label}
                      >
                        <span className="min-w-0 truncate">{label}</span>
                        {inWorkObjects.length > 1 ? (
                          <span className="shrink-0 tabular-nums text-sky-700/80">
                            {slideIndex + 1}/{inWorkObjects.length}
                          </span>
                        ) : null}
                      </div>
                    )
                  })()}
                  {inWorkObjects.length > 1 ? (
                    <button
                      type="button"
                      aria-label="Следующий объект"
                      onClick={() => goSlide(1)}
                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
                    >
                      <RiArrowRightSLine className="h-5 w-5" />
                    </button>
                  ) : null}
                </>
              )}
            </div>

            {inWorkObjects.length > 0 ? (
              <div className="flex min-w-0 flex-nowrap items-center gap-1 sm:gap-1.5">
                {focusedLink ? (
                  <>
                    <button
                      type="button"
                      onClick={() => void copyForemanLink()}
                      className={`${btnSoftPrimaryCls} shrink-0 !px-2.5 whitespace-nowrap`}
                      title="Скопировать ссылку формы для прораба"
                    >
                      {copiedLink ? 'Скопировано' : 'Ссылка прорабу'}
                    </button>
                    <Link
                      to={controlReportPath(focusedLink.token, reportDate)}
                      className={`${btnSecondaryCls} shrink-0 !px-2.5 whitespace-nowrap`}
                    >
                      Форма →
                    </Link>
                  </>
                ) : null}
                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    aria-label="Предыдущий год"
                    onClick={() => goYear(-1)}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
                  >
                    <RiArrowLeftSLine className="h-4 w-4" />
                  </button>
                  <h2 className="min-w-[3.25rem] text-center text-sm font-semibold tabular-nums text-gray-900">
                    {viewYear}
                  </h2>
                  <button
                    type="button"
                    aria-label="Следующий год"
                    disabled={!canGoForward}
                    onClick={() => goYear(1)}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <RiArrowRightSLine className="h-4 w-4" />
                  </button>
                </div>
                <div
                  className="flex shrink-0 flex-nowrap items-center gap-0.5"
                  aria-label="Легенда календаря"
                >
                  <span
                    className={`border border-rose-200 bg-rose-50 text-center text-rose-800 ${dayLegendChipCls}`}
                  >
                    нет
                  </span>
                  <span
                    className={`border border-emerald-200 bg-emerald-50 text-center text-emerald-800 ${dayLegendChipCls}`}
                  >
                    есть
                  </span>
                  <span
                    className={`border border-transparent bg-gray-100 text-center text-gray-400 ${dayLegendChipCls}`}
                  >
                    будущее
                  </span>
                </div>
              </div>
            ) : null}
          </div>

          {inWorkObjects.length > 0 ? (
            <>
              <div
                className="relative w-full touch-pan-y"
                onTouchStart={onCarouselTouchStart}
                onTouchEnd={onCarouselTouchEnd}
              >
                {focusedObject && focusedLink ? (
                  <ObjectCalendarSlide
                    key={focusedObject.id}
                    objectId={focusedObject.id}
                    linkToken={focusedLink.token}
                    reported={focusedReported}
                    viewYear={viewYear}
                    contractIso={focusedContractIso}
                    reportDate={reportDate}
                    onReportDate={setReportDate}
                  />
                ) : null}
              </div>

              {inWorkObjects.length > 1 ? (
                <div className="flex items-center justify-center gap-1.5 pt-0.5">
                  {inWorkObjects.map((o) => (
                    <button
                      key={`dot-${o.id}`}
                      type="button"
                      aria-label={objectDisplayLabel(o)}
                      aria-current={o.id === objectId ? 'true' : undefined}
                      onClick={() => setObjectId(o.id)}
                      className={`h-2.5 rounded-full transition-all ${
                        o.id === objectId
                          ? 'w-5 bg-sky-400'
                          : 'w-2.5 bg-gray-300 hover:bg-gray-400'
                      }`}
                    />
                  ))}
                </div>
              ) : null}
            </>
          ) : (
            <div className="rounded-md border border-dashed border-gray-200 bg-gray-50/80 px-2.5 py-6 text-center text-sm text-gray-500">
              Выберите или добавьте объект в карточке клиента — слот календаря сохранён.
            </div>
          )}
        </div>
      )}

      {/* Phone sticky actions — дубль ключевых кнопок у нижней кромки */}
      {showPhoneSticky ? (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-gray-200 bg-white/95 p-2 shadow-[0_-4px_12px_rgba(0,0,0,0.06)] backdrop-blur sm:hidden">
          <div className="mx-auto grid max-w-lg grid-cols-2 gap-2">
            <button
              type="button"
              onClick={openPeriodReport}
              disabled={!periodFrom || !periodTo}
              className={btnSoftPrimaryCls}
            >
              Сводный
            </button>
            <button
              type="button"
              onClick={openWeeklyPack}
              className={btnSoftPrimaryCls}
            >
              История
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
