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
  computeWeekReportKpi,
  currentWeekSatFri,
  fullWeekSatFri,
  loadControlPeriod,
  saveControlPeriod,
  shiftWeekSatFri,
} from '../../lib/weekRange'
import { useAuth } from '../../contexts/AuthContext'
import { usePageHeaderMeta } from '../../contexts/PageHeaderContext'
import { PhoneActions } from '../ui/PhoneActions'

function controlReportPath(token: string, date: string) {
  return `/control/report/${token}?date=${encodeURIComponent(date)}`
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

function monthShort(month: number) {
  return new Date(2000, month, 1).toLocaleString('ru-RU', { month: 'short' })
}

function countMissInYear(year: number, reported: Set<string>): number {
  const today = new Date()
  const today0 = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  let miss = 0
  for (let m = 0; m < 12; m++) {
    const days = new Date(year, m + 1, 0).getDate()
    for (let d = 1; d <= days; d++) {
      const dayDate = new Date(year, m, d)
      if (dayDate > today0) continue
      const date = `${year}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
      if (!reported.has(date)) miss += 1
    }
  }
  return miss
}

/** Текущий год: прошлый + текущий (−1/+0). Прошлые годы: все 12. */
function monthsForViewYear(viewYear: number): { year: number; month: number }[] {
  const now = new Date()
  const cy = now.getFullYear()
  const cm = now.getMonth()
  if (viewYear < cy) {
    return Array.from({ length: 12 }, (_, m) => ({ year: viewYear, month: m }))
  }
  if (viewYear > cy) return []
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
}: {
  year: number
  month: number
  reported: Set<string>
  reportDate: string
  onPick: (date: string, future: boolean) => void
  /** sm — год (12 мес.), lg — два месяца на всю ширину */
  size?: 'sm' | 'lg'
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
        {monthShort(month)}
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
          if (d.today) cls += large ? ' ring-2 ring-blue-500' : ' ring-1 ring-blue-500'
          if (d.date === reportDate) {
            cls += large
              ? ' outline outline-2 outline-indigo-500'
              : ' outline outline-1 outline-indigo-500'
          }
          return (
            <button
              key={d.date}
              type="button"
              title={d.date}
              onClick={() => onPick(d.date, d.future)}
              className={`flex w-full items-center justify-center font-semibold tabular-nums leading-none ${
                large
                  ? 'h-8 rounded text-sm sm:h-9 sm:text-base'
                  : 'h-4 rounded-[2px] text-[9px]'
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
          <h2 id="control-client-search-title" className="text-base font-semibold text-gray-900">
            Выбор клиента
          </h2>
          <button
            type="button"
            className="shrink-0 rounded-md border border-gray-300 px-2.5 py-1 text-sm text-gray-700 hover:bg-gray-50"
            onClick={onClose}
          >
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
            <li className="px-4 py-6 text-center text-sm text-gray-500">{emptyMessage}</li>
          ) : (
            filtered.map((c) => {
              const workCount = (c.objects ?? []).filter((o) => o.inWork).length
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
                    <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-emerald-800">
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

function ObjectCalendarSlide({
  client,
  object,
  viewYear,
  reportDate,
  onReportDate,
  tick,
  onBump,
}: {
  client: ClientCard
  object: ClientObject
  viewYear: number
  reportDate: string
  onReportDate: (date: string) => void
  tick: number
  onBump: () => void
}) {
  const navigate = useNavigate()
  const [copied, setCopied] = useState(false)

  const link: ControlLink = useMemo(
    () =>
      getOrCreateControlLink({
        clientId: client.id,
        objectId: object.id,
        objectTitle: object.title || object.address,
        objectAddress: object.address,
      }),
    [client.id, object.id, object.title, object.address],
  )

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      onBump()
      await hydrateReportsForToken(link.token)
      if (!cancelled) onBump()
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- bump is setState; token drives reload
  }, [link.token])

  useEffect(() => {
    const refresh = () => {
      onBump()
      void hydrateReportsForToken(link.token).then(onBump)
    }
    const onVis = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    const onReports = (ev: Event) => {
      const detail = (ev as CustomEvent<{ token?: string }>).detail
      if (!detail?.token || detail.token === link.token) onBump()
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
  }, [link.token])

  const reported = useMemo(() => {
    void tick
    return datesWithReports(link.token)
  }, [link.token, tick])

  const miss = useMemo(() => countMissInYear(viewYear, reported), [viewYear, reported])
  const calendarMonths = useMemo(() => monthsForViewYear(viewYear), [viewYear])
  const large = calendarMonths.length <= 2

  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${import.meta.env.BASE_URL.replace(/\/$/, '')}/report/${link.token}`
      : ''

  async function copyLink() {
    if (!shareUrl) return
    await navigator.clipboard.writeText(shareUrl)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div className="overflow-visible">
      <div className="mb-2 flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5 border-t border-gray-100 pt-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-gray-900">
            {object.address || object.title || 'Объект'}
          </p>
          <p className="truncate text-[11px] text-gray-500">
            {object.contractNumber ? `дог. ${object.contractNumber}` : 'без договора'}
            {' · '}
            <span className="text-emerald-700">в работе</span>
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-1.5 text-xs">
          <span className="text-gray-500">
            Без отчёта: <strong className="tabular-nums text-rose-600">{miss}</strong>
          </span>
          <button
            type="button"
            onClick={() => void copyLink()}
            className="inline-flex h-9 items-center justify-center rounded-md border border-blue-200 bg-blue-50 px-2.5 font-semibold text-blue-800 hover:bg-blue-100"
            title="Скопировать ссылку формы для прораба"
          >
            {copied ? 'Скопировано' : 'Ссылка прорабу'}
          </button>
          <Link
            to={controlReportPath(link.token, reportDate)}
            className="inline-flex h-9 items-center justify-center rounded-md border border-gray-300 bg-white px-2.5 font-medium text-blue-700 shadow-sm hover:bg-gray-50"
          >
            Форма →
          </Link>
        </div>
      </div>

      <div
        className={
          large
            ? 'grid w-full grid-cols-2 gap-3 sm:gap-5'
            : 'grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6'
        }
      >
        {calendarMonths.map(({ year, month }) => (
          <MiniMonth
            key={`${object.id}-${year}-${month}`}
            year={year}
            month={month}
            reported={reported}
            reportDate={reportDate}
            size={large ? 'lg' : 'sm'}
            onPick={(date, future) => {
              onReportDate(date)
              if (!future) navigate(controlReportPath(link.token, date))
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

  const weekKpi = useMemo(() => {
    void tick
    return computeWeekReportKpi()
  }, [tick])

  const headerMeta = useMemo(
    () => (
      <span className="text-xs tabular-nums text-gray-600">
        Неделя сб–пт:{' '}
        <strong className="text-emerald-700">{weekKpi.filled}</strong>
        {' / '}
        <strong className="text-rose-600">{weekKpi.missing}</strong>
        <span className="hidden text-gray-400 sm:inline">
          {' '}
          · {weekKpi.objects} об.
        </span>
      </span>
    ),
    [weekKpi],
  )
  usePageHeaderMeta(headerMeta)

  /** Клиенты с ≥1 объектом «в работе»; у прораба — только свои по `prorab`. */
  const inWorkClients = useMemo(() => {
    const base = clients.filter((c) => (c.objects ?? []).some((o) => o.inWork))
    if (!isForeman) return base
    return base.filter((c) => clientMatchesForeman(c, user))
  }, [clients, isForeman, user])

  function clientPickerEmptyMessage(): string {
    if (inWorkClients.length === 0) {
      return isForeman
        ? 'Нет объектов, закреплённых за вами (поле «Прораб» у клиента)'
        : 'Нет клиентов с объектами «в работе»'
    }
    return 'Ничего не найдено'
  }

  const client = clients.find((c) => c.id === clientId) ?? null
  const inWorkObjects: ClientObject[] = useMemo(
    () => (client?.objects ?? []).filter((o) => o.inWork),
    [client],
  )

  const slideIndex = useMemo(() => {
    const i = inWorkObjects.findIndex((o) => o.id === objectId)
    return i >= 0 ? i : 0
  }, [inWorkObjects, objectId])

  const focusedObject = inWorkObjects[slideIndex] ?? null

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

  /** Если сохранённый клиент пропал из области видимости прораба — сбросить. */
  useEffect(() => {
    if (!clientId) return
    if (!inWorkClients.some((c) => c.id === clientId)) {
      setClientId('')
      setObjectId('')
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
    const firstInWork = (c.objects ?? []).find((o) => o.inWork) ?? c.objects[0]
    setObjectId(firstInWork?.id ?? '')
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
            <div className="flex min-w-0 flex-1 items-stretch overflow-hidden rounded-md border border-gray-300 bg-white shadow-sm focus-within:border-blue-500 focus-within:ring-1 focus-within:ring-blue-500 sm:max-w-md">
              <label
                className="flex min-w-0 flex-1 items-center border-r border-gray-200 px-2.5 py-1.5"
                title="Дата начала"
              >
                <input
                  type="date"
                  title="Дата начала"
                  aria-label="Дата начала"
                  className="w-full min-w-0 border-0 bg-transparent p-0 text-sm tabular-nums text-gray-900 outline-none"
                  value={periodFrom}
                  max={todayIso()}
                  onChange={(e) => setPeriodFrom(e.target.value)}
                />
              </label>
              <label
                className="flex min-w-0 flex-1 items-center px-2.5 py-1.5"
                title="Дата окончания"
              >
                <input
                  type="date"
                  title="Дата окончания"
                  aria-label="Дата окончания"
                  className="w-full min-w-0 border-0 bg-transparent p-0 text-sm tabular-nums text-gray-900 outline-none"
                  value={periodTo}
                  max={todayIso()}
                  onChange={(e) => setPeriodTo(e.target.value)}
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => shiftPeriodWeek(-1)}
                className="inline-flex h-9 items-center justify-center rounded-md border border-gray-300 bg-white px-2.5 text-sm font-medium text-gray-800 shadow-sm hover:bg-gray-50"
                title="Предыдущая неделя сб→пт"
              >
                ← нед.
              </button>
              <button
                type="button"
                onClick={() => shiftPeriodWeek(1)}
                className="inline-flex h-9 items-center justify-center rounded-md border border-gray-300 bg-white px-2.5 text-sm font-medium text-gray-800 shadow-sm hover:bg-gray-50"
                title="Следующая неделя сб→пт"
              >
                нед. →
              </button>
              <button
                type="button"
                onClick={openPeriodReport}
                disabled={!periodFrom || !periodTo}
                className="inline-flex h-9 items-center justify-center rounded-md bg-blue-600 px-3 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Сводный
              </button>
              <button
                type="button"
                onClick={openWeeklyPack}
                disabled={!clientId || !focusedObject}
                className="inline-flex h-9 items-center justify-center rounded-md border border-indigo-300 bg-indigo-50 px-3 text-sm font-medium text-indigo-900 shadow-sm hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50"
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
            {isForeman ? (
              <span className="ml-1 font-normal text-gray-400">· ваши объекты</span>
            ) : null}
          </p>
        </div>

        {client ? (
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
            <button
              type="button"
              onClick={() => setClientPickerOpen(true)}
              className="ml-auto inline-flex h-9 shrink-0 items-center justify-center rounded-md border border-gray-300 bg-white px-3 text-sm font-medium text-gray-800 shadow-sm hover:bg-gray-50"
            >
              Изменить
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setClientPickerOpen(true)}
            className="inline-flex h-9 w-full items-center justify-center rounded-md border border-dashed border-blue-300 bg-blue-50/60 px-3 text-sm font-semibold text-blue-900 hover:bg-blue-50 sm:w-auto sm:min-w-[12rem]"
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
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className={panelLabelCls}>
              Объект
              {inWorkObjects.length > 0 ? (
                <span className="ml-1 font-normal tabular-nums text-gray-400">
                  · {slideIndex + 1}/{inWorkObjects.length}
                </span>
              ) : null}
            </p>
            {inWorkObjects.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    aria-label="Предыдущий год"
                    onClick={() => goYear(-1)}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
                  >
                    <RiArrowLeftSLine className="h-4 w-4" />
                  </button>
                  <h2 className="min-w-[3.5rem] text-center text-sm font-semibold tabular-nums text-gray-900">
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
                <div className="flex flex-wrap gap-1 text-[10px]">
                  <span className="rounded-md bg-rose-100 px-1.5 py-0.5 font-medium text-rose-700">
                    нет
                  </span>
                  <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 font-medium text-emerald-700">
                    есть
                  </span>
                  <span className="rounded-md bg-gray-100 px-1.5 py-0.5 font-medium text-gray-600">
                    будущее
                  </span>
                </div>
              </div>
            )}
          </div>

          {inWorkObjects.length === 0 ? (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 text-sm text-amber-800">
              У клиента нет объектов со статусом «в работе».
              <Link
                to={`/clients/${client.id}/main`}
                className="ml-1 font-medium text-blue-700 hover:underline"
              >
                Открыть карточку →
              </Link>
            </div>
          ) : (
            <>
              {inWorkObjects.length > 1 ? (
                <div className="flex gap-1.5 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {inWorkObjects.map((o) => {
                    const active = o.id === objectId
                    const label = o.address || o.title || 'Объект'
                    return (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => setObjectId(o.id)}
                        className={`min-w-0 max-w-[min(100%,20rem)] shrink-0 rounded-md border px-2.5 py-1.5 text-left text-[11px] font-medium leading-snug line-clamp-2 whitespace-normal ${
                          active
                            ? 'border-blue-400 bg-blue-50 text-blue-900 ring-1 ring-blue-200'
                            : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                        }`}
                        title={label}
                      >
                        {label}
                      </button>
                    )
                  })}
                </div>
              ) : null}

              <div
                className="relative touch-pan-y"
                onTouchStart={onCarouselTouchStart}
                onTouchEnd={onCarouselTouchEnd}
              >
                {inWorkObjects.length > 1 ? (
                  <>
                    <button
                      type="button"
                      aria-label="Предыдущий объект"
                      onClick={() => goSlide(-1)}
                      className="absolute left-0 top-1/2 z-10 -translate-x-1 -translate-y-1/2 rounded-md border border-gray-200 bg-white/95 p-1.5 shadow-sm hover:bg-white sm:-translate-x-2"
                    >
                      <RiArrowLeftSLine className="h-5 w-5 text-gray-700" />
                    </button>
                    <button
                      type="button"
                      aria-label="Следующий объект"
                      onClick={() => goSlide(1)}
                      className="absolute right-0 top-1/2 z-10 translate-x-1 -translate-y-1/2 rounded-md border border-gray-200 bg-white/95 p-1.5 shadow-sm hover:bg-white sm:translate-x-2"
                    >
                      <RiArrowRightSLine className="h-5 w-5 text-gray-700" />
                    </button>
                  </>
                ) : null}

                {focusedObject ? (
                  <ObjectCalendarSlide
                    key={focusedObject.id}
                    client={client}
                    object={focusedObject}
                    viewYear={viewYear}
                    reportDate={reportDate}
                    onReportDate={setReportDate}
                    tick={tick}
                    onBump={bump}
                  />
                ) : null}
              </div>

              {inWorkObjects.length > 1 ? (
                <div className="flex items-center justify-center gap-1.5 pt-0.5">
                  {inWorkObjects.map((o) => (
                    <button
                      key={`dot-${o.id}`}
                      type="button"
                      aria-label={o.address || o.title || 'Объект'}
                      aria-current={o.id === objectId ? 'true' : undefined}
                      onClick={() => setObjectId(o.id)}
                      className={`h-2.5 rounded-full transition-all ${
                        o.id === objectId
                          ? 'w-5 bg-blue-500'
                          : 'w-2.5 bg-gray-300 hover:bg-gray-400'
                      }`}
                    />
                  ))}
                </div>
              ) : null}
            </>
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
              className="inline-flex h-11 items-center justify-center rounded-md bg-blue-600 text-sm font-semibold text-white disabled:opacity-50"
            >
              Сводный
            </button>
            <button
              type="button"
              onClick={openWeeklyPack}
              className="inline-flex h-11 items-center justify-center rounded-md border border-indigo-300 bg-indigo-50 text-sm font-semibold text-indigo-900"
            >
              История
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
