import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { RiAttachment2 } from '@remixicon/react'
import { useAuth } from '../../contexts/AuthContext'
import {
  formatCompressNote,
  MAX_VIDEO_UPLOAD_BYTES,
  prepareMediaUpload,
  type PreparedMedia,
} from '../../lib/mediaCompress'
import { loadClients } from '../../lib/clients'
import {
  attachmentKind,
  formatBytes,
  getMediaBlob,
  putMediaBlob,
} from '../../lib/mediaStore'
import {
  getReportForDate,
  hydrateReportsForToken,
  resolveControlLink,
  resolveControlLinkAsync,
  saveDailyReport,
  saveDailyReportAsync,
  todayIso,
  type ControlLink,
  type ReportMediaMeta,
} from '../../lib/objectReports'
import { BrandLogo } from '../common/BrandLogo'
import {
  Field,
  btnPrimaryCls,
  btnSecondaryCls,
  inputCls,
  inputControlCls,
} from '../documents/docUi'
import { SoftDatePicker } from '../ui/SoftDatePicker'

/** Суммарный лимит вложений на один отчёт */
const MAX_REPORT_MEDIA_BYTES = 5 * 1024 * 1024

function Section({
  title,
  children,
}: {
  title?: string
  children: React.ReactNode
}) {
  return (
    <section className="border-b border-gray-100 pb-2.5 last:border-b-0 last:pb-0">
      {title ? (
        <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
          {title}
        </h3>
      ) : null}
      {children}
    </section>
  )
}

function clampDateToToday(iso: string): string {
  const today = todayIso()
  return iso > today ? today : iso
}

function parseReportDate(raw: string | null): string {
  if (raw && /^\d{4}-\d{2}-\d{2}$/.test(raw)) return clampDateToToday(raw)
  return todayIso()
}

export default function PublicReportPage() {
  const { token = '' } = useParams<{ token: string }>()
  const location = useLocation()
  const navigate = useNavigate()
  const { user, can, loading, permissionsReady } = useAuth()
  const embedded = location.pathname.startsWith('/control/report/')
  const [searchParams, setSearchParams] = useSearchParams()
  const [link, setLink] = useState<ControlLink | null>(() =>
    token ? resolveControlLink(token) : null,
  )
  const date = parseReportDate(searchParams.get('date'))
  const fileRef = useRef<HTMLInputElement>(null)

  // Залогиненный с доступом к контролю — форма внутри AppShell
  // (прораб чужого объекта остаётся на публичной странице → отказ ниже)
  useEffect(() => {
    if (embedded || !token || loading || !permissionsReady || !link) return
    if (!user || !can('object_control')) return
    const assigned =
      link.foremanUserId ||
      (link.clientId && link.objectId
        ? loadClients()
            .find((c) => c.id === link.clientId)
            ?.objects.find((o) => o.id === link.objectId)?.foremanUserId
        : '') ||
      ''
    if (user.role === 'foreman' && (!assigned || assigned !== user.id)) return
    const qs = searchParams.toString()
    navigate(`/control/report/${token}${qs ? `?${qs}` : ''}`, { replace: true })
  }, [
    embedded,
    token,
    link,
    user,
    can,
    loading,
    permissionsReady,
    navigate,
    searchParams,
  ])

  const [workerName, setWorkerName] = useState('')
  const [workDone, setWorkDone] = useState('')
  const [problems, setProblems] = useState('')
  const [media, setMedia] = useState<ReportMediaMeta[]>([])
  const [previews, setPreviews] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [sent, setSent] = useState(false)

  useEffect(() => {
    if (!token) {
      setLink(null)
      return
    }
    let cancelled = false
    ;(async () => {
      const resolved = await resolveControlLinkAsync(token)
      if (!cancelled) setLink(resolved)
      await hydrateReportsForToken(token)
    })()
    return () => {
      cancelled = true
    }
  }, [token])

  const address =
    link?.objectAddress?.trim() ||
    link?.objectTitle?.trim() ||
    'Адрес уточняется'

  const today = todayIso()
  const mediaTotalBytes = media.reduce((s, m) => s + (m.size || 0), 0)

  useEffect(() => {
    document.title = 'Отчёт по объекту — СамоСтрой'
  }, [])

  // если в URL дата в будущем — откатить на сегодня
  useEffect(() => {
    const raw = searchParams.get('date')
    if (raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) && raw > today) {
      setSearchParams({ date: today }, { replace: true })
    }
  }, [searchParams, today, setSearchParams])

  useEffect(() => {
    if (!token) return
    let cancelled = false

    function applyLocal() {
      const existing = getReportForDate(token, date)
      setWorkerName(existing?.workerName ?? '')
      setWorkDone(existing?.workDone ?? '')
      setProblems(existing?.problems ?? '')
      setMedia(existing?.media ?? [])
      setSent(Boolean(existing))
    }

    // Сразу из localStorage — не ждать API (иначе форма пустая / «пропал» отчёт)
    applyLocal()
    setMsg('')

    ;(async () => {
      await hydrateReportsForToken(token)
      if (cancelled) return
      applyLocal()
    })()
    return () => {
      cancelled = true
    }
  }, [token, date])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const next: Record<string, string> = {}
      for (const m of media) {
        const blob = await getMediaBlob(m.id)
        if (blob && !cancelled) next[m.id] = URL.createObjectURL(blob)
      }
      if (!cancelled) {
        setPreviews((prev) => {
          Object.values(prev).forEach((u) => URL.revokeObjectURL(u))
          return next
        })
      }
    })()
    return () => {
      cancelled = true
    }
  }, [token, date, media])

  useEffect(() => {
    return () => {
      Object.values(previews).forEach((url) => URL.revokeObjectURL(url))
    }
  }, [previews])

  async function onFiles(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    setMsg('')
    let used = media.reduce((s, m) => s + (m.size || 0), 0)
    const preparedBatch: PreparedMedia[] = []
    for (const raw of files) {
      let prepared: PreparedMedia
      try {
        prepared = await prepareMediaUpload(raw, {
          maxVideoBytes: Math.min(MAX_VIDEO_UPLOAD_BYTES, MAX_REPORT_MEDIA_BYTES - used),
          maxBytes: MAX_REPORT_MEDIA_BYTES - used,
        })
      } catch (err) {
        setMsg(err instanceof Error ? err.message : 'Не удалось обработать файл')
        break
      }
      const file = prepared.file
      const kind = attachmentKind(file.type || raw.type)
      if (kind === 'file') {
        setMsg(`«${raw.name}» — нужны фото или видео`)
        continue
      }
      if (used + file.size > MAX_REPORT_MEDIA_BYTES) {
        setMsg(
          `Лимит вложений ${formatBytes(MAX_REPORT_MEDIA_BYTES)} на отчёт. Сейчас ${formatBytes(used)}, «${raw.name}» не помещается.`,
        )
        break
      }
      const id = `ormedia-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      await putMediaBlob(id, file)
      const meta: ReportMediaMeta = {
        id,
        name: file.name,
        mime: file.type || 'application/octet-stream',
        size: file.size,
        kind,
      }
      used += file.size
      preparedBatch.push(prepared)
      setMedia((prev) => [...prev, meta])
      setPreviews((prev) => ({ ...prev, [id]: URL.createObjectURL(file) }))
    }
    const note = formatCompressNote(preparedBatch)
    if (note) setMsg(`Вложение: ${note}`)
  }

  function removeMedia(id: string) {
    setMedia((prev) => prev.filter((m) => m.id !== id))
    setPreviews((prev) => {
      const next = { ...prev }
      if (next[id]) URL.revokeObjectURL(next[id])
      delete next[id]
      return next
    })
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!token || !link) return
    if (!workerName.trim()) {
      setMsg('Укажите ваше имя')
      return
    }
    if (!workDone.trim()) {
      setMsg('Опишите проделанные работы')
      return
    }
    if (date > todayIso()) {
      setMsg('Дата не может быть позже сегодняшней')
      return
    }
    const total = media.reduce((s, m) => s + (m.size || 0), 0)
    if (total > MAX_REPORT_MEDIA_BYTES) {
      setMsg(`Вложения больше ${formatBytes(MAX_REPORT_MEDIA_BYTES)}`)
      return
    }
    setBusy(true)
    setMsg(media.length ? 'Отправка отчёта и фото…' : 'Отправка отчёта…')
    // Safety net above saveDailyReportAsync budget (35 s) — always leave «Отправка…».
    const HARD_UI_MS = 40_000
    try {
      const payload = {
        token,
        date,
        workerName: workerName.trim(),
        workDone: workDone.trim(),
        problems: problems.trim(),
        media,
      }
      const { synced, error } = await Promise.race([
        saveDailyReportAsync(payload),
        new Promise<{ synced: false; error: string }>((resolve) => {
          window.setTimeout(
            () =>
              resolve({
                synced: false,
                error: `таймаут ${Math.round(HARD_UI_MS / 1000)} с — сеть или туннель`,
              }),
            HARD_UI_MS,
          )
        }),
      ])
      setSent(true)
      // media мог получить remote:true после upload
      const latest = getReportForDate(token, date)
      if (latest?.media) setMedia(latest.media)
      if (synced && error) setMsg(`Отчёт в базе, но не всё ушло: ${error}`)
      else if (synced) setMsg('Отчёт сохранён в общую базу')
      else if (error) setMsg(`Сохранено локально (API: ${error})`)
      else setMsg('Отчёт сохранён (только в этом браузере — API не настроен)')
    } catch (e) {
      try {
        saveDailyReport({
          token,
          date,
          workerName: workerName.trim(),
          workDone: workDone.trim(),
          problems: problems.trim(),
          media,
        })
        setSent(true)
        setMsg(
          `Сохранено локально (${e instanceof Error ? e.message : 'ошибка сети'})`,
        )
      } catch {
        setMsg('Не удалось сохранить')
      }
    } finally {
      setBusy(false)
    }
  }

  const assignedForemanId = (() => {
    if (!link) return ''
    if (link.foremanUserId) return link.foremanUserId
    if (!link.clientId || !link.objectId) return ''
    const client = loadClients().find((c) => c.id === link.clientId)
    return client?.objects.find((o) => o.id === link.objectId)?.foremanUserId || ''
  })()

  /** Залогиненный прораб — только свой объект; токен без логина остаётся основным секретом. */
  const foremanMismatch =
    Boolean(user) &&
    user?.role === 'foreman' &&
    Boolean(assignedForemanId) &&
    assignedForemanId !== user.id

  const foremanUnassigned =
    Boolean(user) && user?.role === 'foreman' && !assignedForemanId

  // Публичная страница: пока редиректим в shell — не мигать формой
  if (
    !embedded &&
    !loading &&
    permissionsReady &&
    user &&
    can('object_control') &&
    !foremanMismatch &&
    !foremanUnassigned
  ) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center bg-gray-50 px-4">
        <p className="text-sm text-gray-500">Открываем форму в CRM…</p>
      </div>
    )
  }

  if (!token || !link) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center bg-gray-50 px-4">
        <p className="text-sm text-gray-600">Ссылка недействительна</p>
      </div>
    )
  }

  if (foremanMismatch || foremanUnassigned) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center bg-violet-50/80 px-4">
        <p className="max-w-sm text-center text-sm text-violet-900">
          {foremanUnassigned
            ? 'На объект не назначен прораб — форма недоступна.'
            : 'Эта ссылка привязана к другому прорабу.'}
        </p>
      </div>
    )
  }

  const hasMedia = media.length > 0
  const subtitle = sent
    ? 'Отчёт прораба · Принят · можно дополнить'
    : 'Отчёт прораба · новый'
  const msgOk = msg.includes('общую базу') || msg.includes('только в этом браузере')

  const card = (
    <form
      onSubmit={onSubmit}
      className="flex max-h-[min(92vh,900px)] w-full max-w-xl flex-col overflow-hidden rounded-none bg-white shadow-lg ring-1 ring-black/5 sm:rounded-xl"
    >
      <div className="flex items-center justify-between gap-3 border-b border-gray-100 px-4 py-2.5">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold leading-snug text-gray-900" title={address}>
            {address}
          </h2>
          <p className="mt-0.5 truncate text-xs text-gray-500">{subtitle}</p>
        </div>
        {embedded && (
          <Link to="/control" className={`${btnSecondaryCls} shrink-0`}>
            Закрыть
          </Link>
        )}
      </div>

      <div className="space-y-2 overflow-y-auto px-4 py-2.5">
        <p className="text-[11px] leading-snug text-gray-500">
          Форма для <span className="font-medium text-gray-700">прораба</span> по этому объекту —
          строители отчёт не заполняют.
        </p>

        <Section>
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="ФИО прораба" className="sm:col-span-2">
              <input
                className={inputControlCls}
                required
                value={workerName}
                onChange={(e) => setWorkerName(e.target.value)}
                placeholder="Иванов Иван Иванович"
                autoComplete="name"
              />
            </Field>
            <Field label="Дата отчёта">
              <SoftDatePicker
                max={today}
                className={inputControlCls}
                value={date}
                aria-label="Дата отчёта"
                onChange={(v) => {
                  if (!v) return
                  setSearchParams({ date: clampDateToToday(v) }, { replace: true })
                }}
              />
            </Field>
            <div className="min-w-0">
              <span className="mb-0.5 block text-[11px] font-medium leading-tight text-gray-500">
                Вложения
              </span>
              <input
                ref={fileRef}
                type="file"
                accept="image/*,video/*"
                multiple
                capture="environment"
                className="sr-only"
                onChange={(e) => void onFiles(e)}
              />
              <button
                type="button"
                title={
                  hasMedia
                    ? `Вложений: ${media.length} · ${formatBytes(mediaTotalBytes)} / ${formatBytes(MAX_REPORT_MEDIA_BYTES)}`
                    : `Прикрепить фото / видео (до ${formatBytes(MAX_REPORT_MEDIA_BYTES)} суммарно)`
                }
                aria-label={hasMedia ? `Вложений: ${media.length}` : 'Прикрепить фото или видео'}
                onClick={() => fileRef.current?.click()}
                className={`inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-md border px-2.5 text-xs font-medium ${
                  hasMedia
                    ? 'border-blue-300 bg-blue-50 text-blue-700'
                    : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
                }`}
              >
                <RiAttachment2 className="h-4 w-4 shrink-0" />
                {hasMedia
                  ? `${media.length} · ${formatBytes(mediaTotalBytes)}`
                  : 'Фото / видео'}
              </button>
            </div>
          </div>

          {hasMedia && (
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {media.map((m) => (
                <li
                  key={m.id}
                  className="relative h-12 w-12 overflow-hidden rounded-md border border-gray-200 bg-gray-100"
                >
                  {m.kind === 'image' && previews[m.id] ? (
                    <img src={previews[m.id]} alt="" className="h-full w-full object-cover" />
                  ) : m.kind === 'video' && previews[m.id] ? (
                    <video src={previews[m.id]} className="h-full w-full object-cover" muted />
                  ) : (
                    <span className="flex h-full items-center justify-center text-[9px] text-gray-500">
                      файл
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => removeMedia(m.id)}
                    className="absolute right-0 top-0 bg-black/60 px-1 text-[10px] leading-none text-white"
                    aria-label="Удалить"
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="Работы за день">
          <div className="space-y-2">
            <Field
              label="Что сделали сегодня (результат работ)"
              hint="Пишите результат («поклейка стен»), а не сопутствующее («мешал бетон», «сверлил»)."
            >
              <textarea
                className={inputCls}
                rows={3}
                required
                value={workDone}
                onChange={(e) => setWorkDone(e.target.value)}
                placeholder="Напр.: поклейка обоев в гостиной; возведены перегородки в санузле; залита стяжка на кухне"
              />
            </Field>
            <Field label="Проблемы / вопросы">
              <textarea
                className={inputCls}
                rows={2}
                value={problems}
                onChange={(e) => setProblems(e.target.value)}
                placeholder="Напр.: нет материала на затирку; вопрос по розеткам на кухне; ждём поставку двери"
              />
            </Field>
          </div>
        </Section>

        <details className="text-[11px] text-gray-600">
          <summary className="cursor-pointer select-none text-[11px] font-semibold uppercase tracking-wide text-gray-500">
            Как заполнять отчёт
          </summary>
          <ul className="mt-1.5 list-disc space-y-1 pl-4 leading-snug">
            <li>
              <strong>Работы:</strong> итог за день — «поклейка стен», «возведены перегородки»,
              «уложена плитка в санузле».
            </li>
            <li>
              <strong>Не писать:</strong> помехи и процесс без результата («мешал бетон»,
              «ждал доставку» — это в проблемы).
            </li>
            <li>
              <strong>Фото/видео:</strong> до 5 МБ суммарно (фото сжимаются автоматически) ·
              лучше результат работ и проблемные места.
            </li>
            <li>
              <strong>Проблемы:</strong> чего не хватает, вопросы к офису, риски срыва срока.
            </li>
          </ul>
        </details>

        {msg && (
          <p
            className={`rounded-md border px-2.5 py-1.5 text-xs ${
              msgOk
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-800'
            }`}
          >
            {msg}
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-1.5 border-t border-gray-100 px-4 py-2 sm:flex sm:flex-wrap">
        <button
          type="submit"
          disabled={busy}
          className={`${btnPrimaryCls} w-full sm:w-auto sm:min-w-[8rem]`}
        >
          {busy ? '…' : sent ? 'Обновить' : 'Отправить'}
        </button>
        {embedded && (
          <Link to="/control" className={`${btnSecondaryCls} w-full sm:w-auto`}>
            К контролю
          </Link>
        )}
      </div>
    </form>
  )

  if (embedded) {
    return (
      <div className="mx-auto max-w-xl px-1 pb-6 sm:px-0">
        {card}
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-100/90">
      <header className="border-b border-gray-200/80 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-12 max-w-xl items-center gap-3 px-4">
          <BrandLogo to={null} size="sm" />
          <span className="h-4 w-px shrink-0 bg-gray-200" aria-hidden />
          <span className="truncate text-sm text-gray-500">Ежедневный отчёт</span>
        </div>
      </header>

      <main className="mx-auto flex max-w-xl justify-center px-0 py-0 sm:px-4 sm:py-8">
        {card}
      </main>
    </div>
  )
}
