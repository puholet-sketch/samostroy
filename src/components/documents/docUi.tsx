import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { filterClientsForUser } from '../../lib/clientAcl'
import { loadClients, type ClientCard, type ClientObject } from '../../lib/clients'
import { PhoneActions } from '../ui/PhoneActions'

/**
 * App-wide compact density (registry `ch` / hub `cj`).
 * Hierarchy: page title (`uiPageTitleCls`) > card title (`uiCardTitleCls`) >
 * body (`uiBodyCls`) > muted/label (`uiMutedCls` / `uiLabelCls`).
 * Controls: h-8 / text-xs; hub tiles/kind tabs stay one step denser (h-7).
 */
export const uiPageTitleCls =
  'truncate text-sm font-semibold leading-none text-gray-900 sm:text-base'
export const uiCardTitleCls = 'text-xs font-semibold leading-snug text-gray-900'
export const uiBodyCls = 'text-xs leading-snug text-gray-700'
export const uiMutedCls = 'text-[11px] leading-snug text-gray-500'
export const uiLabelCls = 'text-[11px] font-medium leading-tight text-gray-500'
export const uiPanelCls =
  'rounded-lg border border-gray-200 bg-white p-2.5 shadow-sm'

export const inputCls =
  'block w-full rounded-md border border-gray-300 bg-white px-2 py-1 text-xs text-gray-900 shadow-sm focus:border-sky-400 focus:outline-none focus:ring-1 focus:ring-sky-400'

/** Single-line fields (text / date / select) — same h-8 as primary/secondary actions. */
export const inputControlCls =
  'box-border block h-8 max-h-8 min-h-8 w-full rounded-md border border-gray-300 bg-white px-2 py-0 text-xs leading-normal text-gray-900 shadow-sm focus:border-sky-400 focus:outline-none focus:ring-1 focus:ring-sky-400'

/**
 * Shared control chrome — pastel palette, fixed h-8, rounded-md.
 * Prefer these over ad-hoc bg-blue-600 / py-0.5 one-offs on labeled buttons.
 *
 * Color roles:
 * - Soft sky (`btnSoftPrimaryCls` / `filterChipCls(true)`) — chips, secondary CTAs, hub «Начать»
 * - Soft amber (`btnPrimaryCls` / `btnSoftAmberCls`) — wizard «Далее» / continue (distinct from sky)
 * - Emerald solid (`btnSuccessSolidCls`) — «Выпустить» / submit-success
 * Never use solid sky-400 + white for labeled soft actions.
 */
export const btnBaseCls =
  'inline-flex h-8 items-center justify-center rounded-md px-2.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40'

/** Soft primary tint — chips / secondary CTAs (matches active wizard step). */
export const btnSoftPrimaryCls = `${btnBaseCls} border border-sky-200 bg-sky-100 text-sky-800 hover:bg-sky-200`

/** Soft amber tint — «Далее» / continue accent (distinct from soft sky). */
export const btnSoftAmberCls = `${btnBaseCls} border border-amber-200 bg-amber-100 text-amber-900 hover:bg-amber-200`

/**
 * Primary continue — soft amber (wizard Next / form submit).
 * Alias of btnSoftAmberCls; kept for call-site readability.
 */
export const btnPrimaryCls = btnSoftAmberCls

/** Secondary / ghost close — white + gray border; same height as primary. */
export const btnSecondaryCls = `${btnBaseCls} border border-gray-300 bg-white text-gray-800 hover:bg-gray-50`

/** Alias for modal «Закрыть» and other quiet dismiss actions. */
export const btnGhostCls = btnSecondaryCls

/** Danger — soft rose (matches control calendar rings). */
export const btnDangerCls = `${btnBaseCls} border border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100`

/** Soft warn (reissue / attention). */
export const btnWarnCls = `${btnBaseCls} border border-amber-300 bg-amber-50 text-amber-950 hover:bg-amber-100`

/** Soft success outline (transfer / confirm-positive). */
export const btnSuccessCls = `${btnBaseCls} border border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100`

/** Soft success fill — wizard «Выпустить» CTAs. */
export const btnSuccessSolidCls = `${btnBaseCls} bg-emerald-400 text-white hover:bg-emerald-500`

/**
 * Filter / segment chips — soft pastel active (client-card tabs language),
 * not solid sky-400 + white. Same h-8 / rounded-md as labeled buttons.
 */
export function filterChipCls(active: boolean): string {
  return `${btnBaseCls} border px-2 ${
    active
      ? 'border-sky-200 bg-sky-100 text-sky-800'
      : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
  }`
}

/**
 * Registry / wizard segmented panel track — Documents hub kind tabs language.
 * Outer: thin gray border, large radius, white fill, tight inner padding.
 */
export const panelStripCls =
  'flex w-full min-w-0 gap-0.5 rounded-lg border border-gray-200 bg-white p-0.5'

/**
 * Segment inside {@link panelStripCls} — soft sky active, transparent inactive.
 * Pass `grow` for equal-width hub tabs; wizard steps stay content-sized.
 */
export function panelTabCls(active: boolean, grow = false): string {
  const base = `inline-flex h-8 min-w-0 items-center justify-center rounded-md px-2 text-xs font-medium transition-colors ${
    grow ? 'flex-1' : 'shrink-0'
  }`
  return active
    ? `${base} border border-sky-200 bg-sky-100 text-sky-800`
    : `${base} border border-transparent text-gray-600 hover:bg-gray-100 hover:text-gray-900`
}

/**
 * Documents hub density — same compact scale as {@link uiPageTitleCls} /
 * registry `text-xs`; hub tiles/kind tabs stay one step denser (h-7).
 */
export const hubPageTitleCls = uiPageTitleCls
export const hubTileCls =
  'rounded-lg border border-gray-200 bg-white p-2.5 shadow-sm transition hover:border-sky-300 hover:shadow'
export const hubTileTitleCls = uiCardTitleCls
export const hubTileDescCls = 'mt-0.5 text-[10px] leading-snug text-gray-500'
/** Soft sky CTA on hub tiles — one step denser than app h-8 buttons. */
export const btnSoftPrimaryCompactCls =
  'inline-flex h-7 items-center justify-center rounded-md border border-sky-200 bg-sky-100 px-2 text-[11px] font-medium text-sky-800 transition-colors hover:bg-sky-200'
/** Alias of {@link inputControlCls} — kept for hub/filter call sites. */
export const inputCompactCls = inputControlCls
export const hubFiltersPanelCls =
  'shrink-0 rounded-lg border border-gray-200 bg-white p-2.5 shadow-sm'

/** Kind tabs on Documents hub — compact twin of {@link panelTabCls}. */
export function panelTabCompactCls(active: boolean, grow = false): string {
  const base = `inline-flex h-7 min-w-0 items-center justify-center rounded-md px-2 text-xs font-medium transition-colors ${
    grow ? 'flex-1' : 'shrink-0'
  }`
  return active
    ? `${base} border border-sky-200 bg-sky-100 text-sky-800`
    : `${base} border border-transparent text-gray-600 hover:bg-gray-100 hover:text-gray-900`
}

/** Wizard step chips — same soft sky segment language as hub kind tabs. */
export function wizardStepCls(active: boolean): string {
  return panelTabCls(active, false)
}

/** Sticky wizard footer actions — Назад / Далее left-aligned as a group. */
export const wizardFooterActionsCls =
  'flex flex-wrap items-center justify-start gap-2'

/**
 * Estimate-step sticky bar: nav left, Итого right under «Сумма» (px-4 = last col).
 */
export const wizardFooterBarCls =
  'flex flex-wrap items-center justify-between gap-x-3 gap-y-2'

/** Right slot for Итого — matches CalculatorPanel «Сумма» cell (text-right + px-4). */
export const wizardFooterTotalCls =
  'shrink-0 whitespace-nowrap px-4 text-right text-xs font-medium tabular-nums text-gray-800'

/**
 * Calc version list row — fixed label column so Изменить/Удалить share one left edge:
 * [radio] [Версия…] [Изменить] [Удалить] …… [сумма] [статус]
 */
export const calcVersionRowCls =
  'grid items-center gap-x-2 gap-y-1 px-2 py-1.5 text-xs hover:bg-gray-50 [grid-template-columns:auto_minmax(12rem,18rem)_auto_auto_minmax(0,1fr)_auto_auto]'

/** Shared registry table chrome (Документы / Клиенты) — compact, no wrap. */
export const registryTableCls = 'w-full text-left text-xs'
export const registryTheadCls = 'bg-gray-50 text-[10px] uppercase tracking-wide text-gray-500'
export const registryThCls = 'whitespace-nowrap px-2.5 py-1.5 font-medium'
export const registryTdCls = 'whitespace-nowrap px-2.5 py-1.5 align-middle'
export const registryTbodyCls = 'divide-y divide-gray-100'
export const registryRowCls = 'cursor-pointer hover:bg-gray-50/80'
/** Soft sky pastel — wizard «Вернуться в реестр» lands on this row. */
export const registryRowHighlightCls =
  'registry-row-highlight bg-sky-100/90 ring-1 ring-inset ring-sky-200/80'
export const registryBadgeCls =
  'inline-block whitespace-nowrap rounded bg-gray-100 px-1.5 py-0.5 text-[10px] text-gray-700'
/** Soft sky pastel — calc version chip on registry rows. */
export const registryVersionBadgeCls =
  'inline-block whitespace-nowrap rounded border border-sky-200 bg-sky-100 px-1.5 py-0.5 text-[10px] font-medium text-sky-800'

/** Hub deep-link after issue: `?highlight=<id>` (+ optional kind filter). */
export function documentsRegistryHighlightHref(
  docId: string,
  opts?: { kind?: string },
): string {
  const p = new URLSearchParams()
  p.set('highlight', docId)
  if (opts?.kind) p.set('kind', opts.kind)
  return `/documents?${p.toString()}`
}

/** Location.state payload for the same highlight (query is preferred). */
export type DocumentsHighlightState = {
  highlightDocId?: string
}
export const registryLinkCls = 'text-[12px] text-blue-700 hover:underline'
export const registryActionLinkCls =
  'inline whitespace-nowrap text-[11px] font-medium text-blue-700 hover:underline'
export const registryActionMutedCls =
  'inline whitespace-nowrap text-[11px] font-medium text-gray-600 hover:underline'
export const registryActionSepCls = 'select-none text-[11px] text-gray-300'

/**
 * Soft sky icon CTA in the sticky «Действия» column — opens DocCardModal.
 * Compact h-7 twin of {@link btnSoftPrimaryCompactCls}, square for ⋯.
 */
export const registryActionIconBtnCls =
  'inline-flex h-7 w-7 items-center justify-center rounded-md border border-sky-200 bg-sky-100 text-sky-800 transition-colors hover:bg-sky-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-300'

/** Sticky-right header cell — corner of sticky thead + sticky actions. */
export const registryStickyActionThCls =
  'sticky top-0 right-0 z-30 w-10 min-w-[2.5rem] max-w-[2.5rem] bg-gray-50 px-1.5 py-1.5 text-center font-medium shadow-[-6px_0_8px_-6px_rgba(15,23,42,0.12)]'

/** Sticky-right body cell — pair with row `group` for hover/highlight bg. */
export const registryStickyActionTdCls =
  'sticky right-0 z-[1] w-10 min-w-[2.5rem] max-w-[2.5rem] whitespace-nowrap bg-white px-1.5 py-1.5 text-center align-middle shadow-[-6px_0_8px_-6px_rgba(15,23,42,0.12)] group-hover:bg-gray-50/80'

export function Field({
  label,
  children,
  className = '',
  hint,
}: {
  label: string
  children: React.ReactNode
  className?: string
  hint?: string
}) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-0.5 block text-[11px] font-medium leading-tight text-gray-500">
        {label}
      </span>
      {children}
      {hint && (
        <span className="mt-0.5 block text-[11px] leading-tight text-gray-400">{hint}</span>
      )}
    </label>
  )
}

export function objectLabel(o: ClientObject): string {
  const main =
    o.title && o.address && o.title !== o.address
      ? `${o.title} — ${o.address}`
      : o.address || o.title || 'Объект'
  return o.contractNumber ? `${main} · дог. ${o.contractNumber}` : main
}

function clientHaystack(c: ClientCard): string {
  return [
    c.name,
    c.email,
    c.mobile,
    c.city,
    c.address,
    ...c.objects.flatMap((o) => [o.title, o.address, o.contractNumber]),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
}

/** Step-1 «Далее» without client — clickable gate (см. 2026-12-04-cb estimate pattern). */
export const WIZARD_GATE_NEED_CLIENT =
  'Выберите клиента — без этого дальнейшее оформление невозможно'

export const WIZARD_GATE_NEED_OBJECT =
  'Выберите объект — без этого дальнейшее оформление невозможно'

export const WIZARD_GATE_NEED_ADDRESS =
  'Укажите адрес объекта — без этого дальнейшее оформление невозможно'

export const WIZARD_GATE_NEED_CONTRACT =
  'Выберите согласованный договор — без этого дальнейшее оформление невозможно'

export const WIZARD_GATE_NEED_ACT_LINES =
  'Отметьте работы из согласованной сметы — без этого выпуск акта невозможен'

export type ClientObjectStepGate =
  | { ok: true }
  | { ok: false; reason: 'need_client' | 'need_object'; message: string }

/** Гейт шага «Клиент и объект» → «Далее»: сначала клиент, затем объект. */
export function evaluateClientObjectStepGate(opts: {
  client: unknown | null | undefined
  objectId: string
}): ClientObjectStepGate {
  if (!opts.client) {
    return { ok: false, reason: 'need_client', message: WIZARD_GATE_NEED_CLIENT }
  }
  if (!opts.objectId.trim()) {
    return { ok: false, reason: 'need_object', message: WIZARD_GATE_NEED_OBJECT }
  }
  return { ok: true }
}

export function isWizardGateMessage(msg: string): boolean {
  return (
    msg === WIZARD_GATE_NEED_CLIENT ||
    msg === WIZARD_GATE_NEED_OBJECT ||
    msg === WIZARD_GATE_NEED_ADDRESS ||
    msg === WIZARD_GATE_NEED_CONTRACT ||
    msg === WIZARD_GATE_NEED_ACT_LINES
  )
}

export function useClientObjectPicker(initialClientId = '', initialObjectId = '') {
  const { user } = useAuth()
  const [clientsRaw, setClientsRaw] = useState(() => loadClients())
  const clients = useMemo(
    () => filterClientsForUser(clientsRaw, user),
    [clientsRaw, user],
  )
  const [q, setQ] = useState('')
  const [clientId, setClientId] = useState(initialClientId)
  const [objectId, setObjectId] = useState(initialObjectId)

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (!s) return clients
    return clients.filter((c) => clientHaystack(c).includes(s))
  }, [clients, q])

  const client = clients.find((c) => c.id === clientId) ?? null
  const objects = client?.objects ?? []
  const selectedObject = objects.find((o) => o.id === objectId) ?? null

  function reloadClients() {
    setClientsRaw(loadClients())
  }

  function pickClient(c: ClientCard) {
    setClientId(c.id)
    setQ('')
    const objs = c.objects ?? []
    if (objs.length === 1) setObjectId(objs[0].id)
    else setObjectId('')
  }

  function clearClient() {
    setClientId('')
    setObjectId('')
  }

  function hydrate(nextClientId: string, nextObjectId: string) {
    setClientId(nextClientId)
    setObjectId(nextObjectId)
  }

  return {
    clients,
    filtered,
    q,
    setQ,
    clientId,
    objectId,
    setObjectId,
    client,
    objects,
    selectedObject,
    pickClient,
    clearClient,
    reloadClients,
    hydrate,
  }
}

/** Safe in-app return path for client-card → wizard round-trip. */
export function safeAppReturnPath(raw: string | null | undefined): string {
  const v = (raw || '').trim()
  if (!v.startsWith('/') || v.startsWith('//')) return ''
  return v
}

/** Inject/override query keys on a relative return path (e.g. objectId after add). */
export function withReturnQuery(
  returnTo: string,
  patch: Record<string, string | undefined | null>,
): string {
  const base = safeAppReturnPath(returnTo)
  if (!base) return ''
  const qIdx = base.indexOf('?')
  const path = qIdx >= 0 ? base.slice(0, qIdx) : base
  const params = new URLSearchParams(qIdx >= 0 ? base.slice(qIdx + 1) : '')
  for (const [k, v] of Object.entries(patch)) {
    if (v == null || v === '') params.delete(k)
    else params.set(k, v)
  }
  const qs = params.toString()
  return qs ? `${path}?${qs}` : path
}

export function ClientObjectPicker({
  picker,
  returnTo,
}: {
  picker: ReturnType<typeof useClientObjectPicker>
  /** Wizard URL restored after «Добавить объект» on the client card. */
  returnTo?: string
}) {
  const {
    filtered,
    q,
    setQ,
    client,
    clientId,
    objects,
    objectId,
    setObjectId,
    pickClient,
    clearClient,
  } = picker
  const showList = q.trim().length > 0 || !client
  const safeReturn = safeAppReturnPath(returnTo)
  const addObjectHref =
    client && safeReturn
      ? `/clients/${client.id}/objects?addObject=1&returnTo=${encodeURIComponent(safeReturn)}`
      : client
        ? `/clients/${client.id}/objects`
        : ''

  return (
    <div className="space-y-2 rounded-lg border border-gray-200 bg-white p-3 shadow-sm">
      <div
        className={`grid gap-2 ${
          client ? 'grid-cols-1 sm:grid-cols-2 sm:items-start' : 'grid-cols-1'
        }`}
      >
        <div className="min-w-0 space-y-1.5">
          <input
            className={inputControlCls}
            placeholder="Поиск клиента…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          {showList && (
            <div className="max-h-28 overflow-y-auto rounded-md border border-gray-200">
              {filtered.length === 0 ? (
                <p className="px-2 py-2 text-xs text-gray-500">Никого не найдено</p>
              ) : (
                <ul className="divide-y divide-gray-100">
                  {filtered.slice(0, 8).map((c) => (
                    <li
                      key={c.id}
                      className={`flex items-center gap-2 px-2 py-1.5 text-xs ${
                        clientId === c.id ? 'bg-sky-50' : 'hover:bg-sky-50/60'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => pickClient(c)}
                        className="min-w-0 flex-1 truncate text-left font-medium text-gray-900"
                      >
                        {c.name || 'Без имени'}
                      </button>
                      <PhoneActions
                        phone={c.mobile}
                        showNumber
                        size="sm"
                        active={c.messengers}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
        {client && (
          <div
            className="box-border flex h-8 max-h-8 min-h-8 min-w-0 w-full items-center gap-1 overflow-hidden rounded-md border border-sky-200 bg-sky-100 px-2 text-xs leading-none text-sky-800 shadow-sm"
            title={client.name}
          >
            <span className="min-w-0 flex-1 truncate font-medium leading-none">
              {client.name}
            </span>
            <Link
              to={`/clients/${client.id}/docs`}
              className="inline-flex h-full shrink-0 items-center whitespace-nowrap text-[11px] font-medium leading-none text-sky-700 hover:underline"
            >
              Документы КК →
            </Link>
            <button
              type="button"
              className="inline-flex h-full shrink-0 items-center px-0.5 text-xs leading-none text-sky-600 hover:text-sky-900"
              onClick={clearClient}
              aria-label="Сбросить клиента"
            >
              ×
            </button>
          </div>
        )}
      </div>
      {client && (
        <div className="space-y-1">
          <Field
            label="Объект"
            hint={
              objects.length > 1
                ? 'У клиента несколько объектов — выберите конкретный'
                : undefined
            }
          >
            {objects.length === 0 ? (
              <p className="text-xs text-amber-700">
                Нет объектов — добавьте адрес через «Добавить объект».
              </p>
            ) : (
              <select
                className={inputControlCls}
                value={objectId}
                onChange={(e) => setObjectId(e.target.value)}
              >
                <option value="">Выберите объект…</option>
                {objects.map((o) => (
                  <option key={o.id} value={o.id}>
                    {objectLabel(o)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          {addObjectHref && (
            <Link
              to={addObjectHref}
              className="inline-flex text-[11px] font-medium text-sky-700 hover:text-sky-900 hover:underline"
            >
              + Добавить объект
            </Link>
          )}
        </div>
      )}
    </div>
  )
}

/** Step chips for document wizards — panel strip like Documents hub kind tabs. */
export function WizardSteps({
  labels,
  active,
}: {
  labels: readonly string[]
  active: number
}) {
  return (
    <ol className={`${panelStripCls} flex-wrap`} aria-label="Шаги мастера">
      {labels.map((label, i) => (
        <li key={label} className={wizardStepCls(active === i + 1)}>
          {i + 1}. {label}
        </li>
      ))}
    </ol>
  )
}

export function WizardShell({
  steps,
  children,
  footer,
}: {
  /** Step chips row. Hub exit is «Назад» in the sticky footer, not here. */
  steps?: React.ReactNode
  children: React.ReactNode
  footer?: React.ReactNode
}) {
  return (
    <div className="min-w-0 space-y-3 pb-28">
      {steps && <div className="min-w-0 overflow-x-auto">{steps}</div>}
      {children}
      {footer && (
        <div
          data-sticky-footer
          className="sticky bottom-0 z-10 -mx-4 border-t border-gray-200 bg-white/95 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8"
        >
          {footer}
        </div>
      )}
    </div>
  )
}

export const todayIso = () => new Date().toISOString().slice(0, 10)
