import { useEffect, useState, type FormEvent } from 'react'
import { api } from '../../services/api'
import { useAuth } from '../../contexts/AuthContext'
import { runDeadlineNotify, SPRINT_NOTIFY_PHONE } from '../../lib/deadlineNotify'
import {
  clearErrorLog,
  loadErrorLog,
  type ErrorLogEntry,
} from '../../lib/errorLog'
import {
  DEFAULT_FEEDBACK_EMAIL_TO,
  loadFeedbackApiConfig,
  loadFeedbackEmailConfig,
  saveFeedbackApiConfig,
  saveFeedbackEmailConfig,
} from '../../lib/feedbackConfig'
import { formatRuPhone } from '../../lib/phoneActions'
import { formatDeadlineLine } from '../../lib/stageDeadlines'
import { formatDateTimeRuSec } from '../../lib/userDisplay'
import {
  MVP_MODULE_LABEL,
  MVP_MODULES,
  type ModuleKey,
  type Role,
  type User,
} from '../../services/types'
import {
  btnDangerCls,
  btnSecondaryCls,
  btnSoftPrimaryCls,
  inputCompactCls,
  uiBodyCls,
  uiLabelCls,
  uiMutedCls,
} from '../documents/docUi'
import { Panel } from '../ui/Kpi'

/**
 * Shared action width across Settings (Учётки + API).
 * Sized for the longest label «Проверить и отправить»; h-8 from btnBaseCls.
 */
const settingsActionBtnCls = 'w-full shrink-0 sm:w-auto sm:min-w-[13rem]'

type SecurityTab = 'accounts' | 'integrations'

const TABS: { id: SecurityTab; label: string }[] = [
  { id: 'accounts', label: 'Учётки' },
  { id: 'integrations', label: 'API / уведомления' },
]

const NAV_MODULES = MVP_MODULES.filter((m) => m !== 'feedback')

const ROLE_OPTS: { id: Role; label: string; defaultModules: ModuleKey[] }[] = [
  {
    id: 'owner',
    label: 'Владелец',
    defaultModules: [...NAV_MODULES],
  },
  {
    id: 'developer',
    label: 'Разработчик',
    defaultModules: ['updates', 'object_control'],
  },
  {
    id: 'manager',
    label: 'Менеджер',
    defaultModules: ['clients', 'documents', 'object_control', 'updates'],
  },
  {
    id: 'foreman',
    label: 'Прораб',
    defaultModules: ['object_control'],
  },
]

const SECURITY_ROLES = new Set<Role>(ROLE_OPTS.map((r) => r.id))

/** Разделы в чекбоксах учётки — без скрытого модуля «Замечания». */
const ACCOUNT_VISIBLE_MODULES = NAV_MODULES

type AccountPane = 'idle' | 'create' | 'edit'

function normalizeSecurityRole(role: Role): Role {
  if (SECURITY_ROLES.has(role)) return role
  return 'foreman'
}

function roleLabel(role: Role): string {
  return ROLE_OPTS.find((r) => r.id === role)?.label ?? role
}

const emptyForm = (): Omit<User, 'id'> & { id?: string } => ({
  login: '',
  password: '',
  name: '',
  phone: '',
  role: 'foreman',
  active: true,
  allowedModules: ['object_control'],
})

export default function SecurityPage() {
  const { user: me, can } = useAuth()
  const [tab, setTab] = useState<SecurityTab>('accounts')
  const [users, setUsers] = useState<User[]>([])
  const [form, setForm] = useState(emptyForm())
  const [editingId, setEditingId] = useState<string | null>(null)
  const [pane, setPane] = useState<AccountPane>('idle')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  async function reload() {
    setUsers(await api.users.list())
  }

  useEffect(() => {
    document.title = 'Настройки — СамоСтрой'
    void reload()
  }, [])

  if (me?.role !== 'owner' && !can('security', 'write')) {
    return (
      <Panel>
        <p className={uiBodyCls}>Раздел доступен только владельцу.</p>
      </Panel>
    )
  }

  function selectAccount(u: User) {
    const role = normalizeSecurityRole(u.role)
    setPane('edit')
    setEditingId(u.id)
    setForm({
      id: u.id,
      login: u.login,
      password: u.password,
      name: u.name,
      phone: u.phone ? formatRuPhone(u.phone) : '',
      role,
      active: u.active,
      allowedModules: (u.allowedModules?.length
        ? [...u.allowedModules]
        : [...(ROLE_OPTS.find((r) => r.id === role)?.defaultModules ?? ['object_control'])]
      ).filter((m) => m !== 'feedback'),
    })
    setMsg('')
  }

  function startCreate() {
    setPane('create')
    setEditingId(null)
    setForm(emptyForm())
    setMsg('')
  }

  function clearPane() {
    setPane('idle')
    setEditingId(null)
    setForm(emptyForm())
    setMsg('')
  }

  function toggleModule(mod: ModuleKey) {
    const cur = new Set(form.allowedModules ?? [])
    if (cur.has(mod)) cur.delete(mod)
    else cur.add(mod)
    // security только у владельца
    if (form.role !== 'owner') cur.delete('security')
    setForm((f) => ({ ...f, allowedModules: [...cur] }))
  }

  function onRoleChange(role: Role) {
    setForm((f) => {
      // Смена роли → пресет модулей; повторный выбор той же роли не затирает overrides.
      if (normalizeSecurityRole(f.role) === role) return { ...f, role }
      const def = ROLE_OPTS.find((r) => r.id === role)?.defaultModules ?? []
      return { ...f, role, allowedModules: [...def] }
    })
  }

  function isLastOwner(id: string | null | undefined): boolean {
    if (!id) return false
    const owners = users.filter((u) => u.role === 'owner')
    return owners.length <= 1 && owners.some((u) => u.id === id)
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!form.login.trim() || !form.name.trim() || !form.password.trim()) {
      setMsg('Заполните имя, логин и пароль')
      return
    }
    setBusy(true)
    setMsg('')
    try {
      const role = normalizeSecurityRole(form.role)
      const mods = (form.allowedModules ?? []).filter((m) => m !== 'feedback')
      if (role === 'owner' && !mods.includes('security')) mods.push('security')
      if (role !== 'owner') {
        const i = mods.indexOf('security')
        if (i >= 0) mods.splice(i, 1)
      }
      const prev = editingId ? users.find((u) => u.id === editingId) : undefined
      if (prev?.role === 'owner' && isLastOwner(prev.id)) {
        if (role !== 'owner' || !form.active) {
          setMsg('Нужен хотя бы один активный владелец')
          return
        }
      }
      const row: User = {
        id: editingId || `u-${Date.now()}`,
        login: form.login.trim(),
        password: form.password,
        name: form.name.trim(),
        phone: (form.phone || '').trim(),
        role,
        active: form.active,
        allowedModules: mods,
      }
      const existsLogin = users.some(
        (u) => u.login.toLowerCase() === row.login.toLowerCase() && u.id !== row.id,
      )
      if (existsLogin) {
        setMsg('Такой логин уже занят')
        return
      }
      const wasCreate = pane === 'create'
      await api.users.upsert(row)
      await reload()
      selectAccount(row)
      setMsg(wasCreate ? 'Учётная запись создана' : 'Учётная запись обновлена')
    } catch (err) {
      setMsg(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  async function onDelete(id: string) {
    if (id === me?.id) {
      setMsg('Нельзя удалить свою учётную запись')
      return
    }
    if (isLastOwner(id)) {
      setMsg('Нельзя удалить последнего владельца')
      return
    }
    if (!confirm('Удалить учётную запись?')) return
    try {
      await api.users.remove(id)
      await reload()
      if (editingId === id) clearPane()
      setMsg('Удалено')
    } catch (err) {
      setMsg(err instanceof Error ? err.message : String(err))
    }
  }

  const inputCls = inputCompactCls

  return (
    <div className="space-y-3">
      <p className={uiMutedCls}>
        Учётки — это люди: сколько угодно записей, у каждой одна из 4 ролей. Роли: владелец
        (полный контур), разработчик (обновления / контроль, без PII клиентов), менеджер (свои
        клиенты), прораб (контроль объекта). Прорабов и менеджеров можно заводить много.
      </p>

      <div className="flex flex-wrap gap-0.5 border-b border-gray-200">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`-mb-px border-b-2 px-2 py-1.5 text-xs font-medium ${
              tab === t.id
                ? 'border-sky-300 text-sky-800'
                : 'border-transparent text-gray-500 hover:text-gray-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'integrations' && (
        <div className="space-y-4">
          <DeadlineNotifyPanel />
          <FeedbackApiSettings />
          <FeedbackEmailSettings />
          <ErrorLogPanel />
        </div>
      )}

      {tab === 'accounts' && (
        <div className="grid gap-3 lg:grid-cols-2">
          <Panel className="!p-3 sm:!p-3">
            <div className="mb-2 flex items-center justify-end">
              <button
                type="button"
                onClick={startCreate}
                className={`${btnSoftPrimaryCls} ${settingsActionBtnCls}`}
              >
                Добавить
              </button>
            </div>
            <ul className="divide-y divide-gray-100">
              {users.map((u) => {
                const selected = pane === 'edit' && editingId === u.id
                const role = roleLabel(normalizeSecurityRole(u.role))
                const deleteBlocked = u.id === me?.id || isLastOwner(u.id)
                return (
                  <li key={u.id} className="flex items-center gap-2 py-1.5">
                    <button
                      type="button"
                      onClick={() => selectAccount(u)}
                      className={`min-w-0 flex-1 rounded-md px-2 py-1.5 text-left transition-colors ${
                        selected
                          ? 'bg-sky-100 ring-1 ring-sky-200'
                          : 'hover:bg-gray-50'
                      }`}
                    >
                      <p className="truncate text-xs text-gray-900">
                        <span className="font-medium">
                          {u.name} ({role})
                        </span>
                        <span className="ml-1.5 font-normal text-gray-400">@{u.login}</span>
                        {!u.active ? (
                          <span className="ml-1.5 text-[11px] text-amber-600">откл.</span>
                        ) : null}
                      </p>
                    </button>
                    <button
                      type="button"
                      disabled={deleteBlocked}
                      title={
                        u.id === me?.id
                          ? 'Нельзя удалить свою учётную запись'
                          : isLastOwner(u.id)
                            ? 'Нельзя удалить последнего владельца'
                            : undefined
                      }
                      className={`${btnDangerCls} ${settingsActionBtnCls}`}
                      onClick={(e) => {
                        e.stopPropagation()
                        void onDelete(u.id)
                      }}
                    >
                      Удалить
                    </button>
                  </li>
                )
              })}
            </ul>
          </Panel>

          <Panel className="!p-3 sm:!p-3">
            {pane === 'idle' && (
              <p className={`py-6 text-center ${uiBodyCls} text-gray-500`}>выберите УЗ</p>
            )}
            {(pane === 'create' || pane === 'edit') && (
              <form onSubmit={onSubmit} className="space-y-2">
                <label className="block">
                  <span className={`mb-0.5 block ${uiLabelCls}`}>Имя</span>
                  <input
                    className={inputCls}
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                  />
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <label className="block">
                    <span className={`mb-0.5 block ${uiLabelCls}`}>Логин</span>
                    <input
                      className={inputCls}
                      value={form.login}
                      onChange={(e) => setForm({ ...form, login: e.target.value })}
                      autoComplete="off"
                    />
                  </label>
                  <label className="block">
                    <span className={`mb-0.5 block ${uiLabelCls}`}>Пароль</span>
                    <input
                      className={inputCls}
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                      autoComplete="new-password"
                    />
                  </label>
                </div>
                <label className="block">
                  <span className={`mb-0.5 block ${uiLabelCls}`}>
                    Телефон (Telegram / уведомления)
                  </span>
                  <input
                    className={inputCls}
                    value={form.phone || ''}
                    onChange={(e) =>
                      setForm({ ...form, phone: formatRuPhone(e.target.value) })
                    }
                    placeholder="+7 (999) 123-45-67"
                    inputMode="tel"
                  />
                  <span className="mt-0.5 block text-[11px] text-gray-400">
                    Дедлайны этапов: email + TG через API; +79773639300 всегда в рассылке.
                  </span>
                </label>
                <label className="block">
                  <span className={`mb-0.5 block ${uiLabelCls}`}>Роль</span>
                  <select
                    className={inputCls}
                    value={normalizeSecurityRole(form.role)}
                    onChange={(e) => onRoleChange(e.target.value as Role)}
                  >
                    {ROLE_OPTS.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </label>

                <fieldset>
                  <legend className="mb-1 text-xs font-medium text-gray-500">
                    Видимые разделы
                  </legend>
                  <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                    {ACCOUNT_VISIBLE_MODULES.map((mod) => {
                      const locked = form.role !== 'owner' && mod === 'security'
                      const checked = Boolean(form.allowedModules?.includes(mod))
                      return (
                        <label
                          key={mod}
                          className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs ${
                            locked
                              ? 'border-gray-100 text-gray-400'
                              : 'border-gray-200 text-gray-800'
                          }`}
                        >
                          <input
                            type="checkbox"
                            disabled={locked}
                            checked={checked && !locked}
                            onChange={() => toggleModule(mod)}
                          />
                          {MVP_MODULE_LABEL[mod]}
                        </label>
                      )
                    })}
                  </div>
                </fieldset>

                <label className="inline-flex items-center gap-2 text-xs text-gray-700">
                  <input
                    type="checkbox"
                    checked={form.active}
                    onChange={(e) => setForm({ ...form, active: e.target.checked })}
                  />
                  Активна
                </label>

                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  <button
                    type="submit"
                    disabled={busy}
                    className={`${btnSoftPrimaryCls} ${settingsActionBtnCls}`}
                  >
                    {busy ? '…' : pane === 'edit' ? 'Сохранить' : 'Создать'}
                  </button>
                  <button
                    type="button"
                    onClick={clearPane}
                    className={`${btnSecondaryCls} ${settingsActionBtnCls}`}
                  >
                    Отмена
                  </button>
                </div>
                {msg && <p className="text-xs text-emerald-700">{msg}</p>}
              </form>
            )}
            {pane === 'idle' && msg && (
              <p className="mt-2 text-center text-xs text-emerald-700">{msg}</p>
            )}
          </Panel>
        </div>
      )}
    </div>
  )
}

function DeadlineNotifyPanel() {
  const [busy, setBusy] = useState(false)
  const [log, setLog] = useState('')

  async function run(force: boolean) {
    setBusy(true)
    setLog('')
    try {
      const r = await runDeadlineNotify({ withinDays: 3, force })
      if (r.deadlines.length === 0) {
        setLog('Ближайших дедлайнов (3 дня) нет. Нужны объекты «в работе» с датой старта.')
        return
      }
      if (r.alreadySent && !force) {
        setLog(`Уже отправляли сегодня (${r.deadlines.length} шт.). «Принудительно» — повтор.`)
        return
      }
      const lines = [
        `Дедлайнов: ${r.deadlines.length}`,
        `Получатели: ${r.recipients.map((x) => `${x.name} ${x.phone ? formatRuPhone(x.phone) || x.phone : ''}`).join('; ')}`,
        `Email: ${r.email.skipped ? 'пропуск' : r.email.ok ? 'ok' : r.email.error}`,
        `Telegram: ${r.telegram.skipped ? 'пропуск (API/туннель)' : r.telegram.ok ? 'ok' : r.telegram.error}`,
        '',
        ...r.deadlines.slice(0, 8).map((d) => formatDeadlineLine(d)),
      ]
      setLog(lines.join('\n'))
    } catch (e) {
      setLog(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel title="Дедлайны этапов → email + Telegram">
      <p className={`mb-2 ${uiBodyCls}`}>
        От даты старта объекта считаются этапы договора (дизайн / ремонт). Рассылка на{' '}
        <span className="font-medium tabular-nums">{SPRINT_NOTIFY_PHONE}</span>, прораба и
        владельца (телефоны в учётках). TG — через Feedback API + бот; без Docker/ngrok/токена
        останется email (Web3Forms).
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => void run(false)}
          className={`${btnSoftPrimaryCls} ${settingsActionBtnCls}`}
        >
          {busy ? '…' : 'Проверить и отправить'}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void run(true)}
          className={`${btnSecondaryCls} ${settingsActionBtnCls}`}
        >
          Принудительно
        </button>
      </div>
      {log && (
        <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-md bg-gray-50 p-2 text-[11px] text-gray-700">
          {log}
        </pre>
      )}
    </Panel>
  )
}

function ErrorLogPanel() {
  const [entries, setEntries] = useState<ErrorLogEntry[]>([])

  function reload() {
    setEntries(loadErrorLog())
  }

  useEffect(() => {
    reload()
  }, [])

  return (
    <Panel title="Журнал ошибок API (это устройство)">
      <p className="mb-2 text-[11px] text-gray-500">
        Кольцевой буфер в localStorage (`samostroy:error_log`) — fetch fail, таймаут, 4xx/5xx,
        fallback отчёта в локальное хранилище. Без Sentry.
      </p>
      <div className="mb-2 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={reload}
          className={`${btnSecondaryCls} ${settingsActionBtnCls}`}
        >
          Обновить
        </button>
        <button
          type="button"
          onClick={() => {
            clearErrorLog()
            reload()
          }}
          className={`${btnSecondaryCls} ${settingsActionBtnCls}`}
        >
          Очистить
        </button>
      </div>
      {entries.length === 0 ? (
        <p className={uiMutedCls}>Пока пусто</p>
      ) : (
        <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-md bg-gray-50 p-2 text-[11px] text-gray-800">
          {entries
            .map((e) => {
              const bits = [
                formatDateTimeRuSec(e.at),
                e.kind,
                e.message,
                e.status != null ? `status=${e.status}` : '',
                e.url ? `url=${e.url}` : '',
                e.route ? `route=${e.route}` : '',
                e.detail || '',
              ].filter(Boolean)
              return bits.join(' · ')
            })
            .join('\n')}
        </pre>
      )}
    </Panel>
  )
}

function FeedbackApiSettings() {
  const [baseUrl, setBaseUrl] = useState('')
  const [token, setToken] = useState('')
  const [saved, setSaved] = useState('')

  useEffect(() => {
    const cfg = loadFeedbackApiConfig()
    setBaseUrl(cfg.baseUrl)
    setToken(cfg.token)
  }, [])

  function onSave(e: FormEvent) {
    e.preventDefault()
    saveFeedbackApiConfig({ baseUrl: baseUrl.trim(), token: token.trim() })
    setSaved('Сохранено в этом браузере')
  }

  const inputCls = inputCompactCls

  return (
    <Panel title="Feedback API (Docker / Termux)">
      <form onSubmit={onSave} className="grid gap-3 sm:grid-cols-2">
        <label className="block sm:col-span-2">
          <span className={`mb-0.5 block ${uiLabelCls}`}>
            Base URL (localhost при Docker на ПК, cloudflared / ngrok с телефона)
          </span>
          <input
            className={inputCls}
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder="http://127.0.0.1:8787"
          />
        </label>
        <label className="block sm:col-span-2">
          <span className={`mb-0.5 block ${uiLabelCls}`}>X-Feedback-Token</span>
          <input
            className={inputCls}
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="секрет из bots/feedback-bot/.env"
            autoComplete="off"
          />
        </label>
        <div className="flex items-center gap-2 sm:col-span-2">
          <button type="submit" className={`${btnSoftPrimaryCls} ${settingsActionBtnCls}`}>
            Сохранить API
          </button>
          {saved && <span className="text-xs text-emerald-700">{saved}</span>}
        </div>
        <p className="text-[11px] text-gray-400 sm:col-span-2">
          Приоритет Base URL: это поле (если сохранено) → runtime{' '}
          <code className="text-[10px]">api-config.json</code> на Pages → сборка{' '}
          <code className="text-[10px]">VITE_FEEDBACK_API_URL</code>. См. docs/modules/feedback.md.
          Без API замечания остаются локально — для GitHub Pages настройте email ниже.
        </p>
      </form>
    </Panel>
  )
}

function FeedbackEmailSettings() {
  const [accessKey, setAccessKey] = useState('')
  const [emailTo, setEmailTo] = useState(DEFAULT_FEEDBACK_EMAIL_TO)
  const [saved, setSaved] = useState('')

  useEffect(() => {
    const cfg = loadFeedbackEmailConfig()
    setAccessKey(cfg.accessKey)
    setEmailTo(cfg.emailTo)
  }, [])

  function onSave(e: FormEvent) {
    e.preventDefault()
    saveFeedbackEmailConfig({
      accessKey: accessKey.trim(),
      emailTo: emailTo.trim() || DEFAULT_FEEDBACK_EMAIL_TO,
    })
    setSaved('Сохранено в этом браузере')
  }

  const inputCls = inputCompactCls

  return (
    <Panel title="Feedback email (Web3Forms → GitHub Pages)">
      <form onSubmit={onSave} className="grid gap-3 sm:grid-cols-2">
        <label className="block sm:col-span-2">
          <span className={`mb-0.5 block ${uiLabelCls}`}>
            Метка ящика команды (в письме; доставка = email Access Key, не это поле)
          </span>
          <input
            className={inputCls}
            type="email"
            value={emailTo}
            onChange={(e) => setEmailTo(e.target.value)}
            placeholder={DEFAULT_FEEDBACK_EMAIL_TO}
          />
        </label>
        <label className="block sm:col-span-2">
          <span className={`mb-0.5 block ${uiLabelCls}`}>
            Web3Forms Access Key (создайте ключ, подтвердив нужный ящик — на него и придут письма)
          </span>
          <input
            className={inputCls}
            value={accessKey}
            onChange={(e) => setAccessKey(e.target.value)}
            placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
            autoComplete="off"
          />
        </label>
        <div className="flex items-center gap-2 sm:col-span-2">
          <button type="submit" className={`${btnSoftPrimaryCls} ${settingsActionBtnCls}`}>
            Сохранить email
          </button>
          {saved && <span className="text-xs text-emerald-700">{saved}</span>}
        </div>
        <p className="text-[11px] text-gray-400 sm:col-span-2">
          Без ключа на Pages замечания не доходят до разработчика. Шаги:{' '}
          docs/modules/feedback.md · .env.example (`VITE_WEB3FORMS_ACCESS_KEY`,
          `VITE_FEEDBACK_EMAIL_TO`).
        </p>
      </form>
    </Panel>
  )
}
