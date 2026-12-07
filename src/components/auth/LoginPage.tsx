import { useEffect, useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { maxHref, whatsappHref } from '../../lib/phoneActions'
import { BrandLogo } from '../common/BrandLogo'
import { homePathForUser } from '../layout/routes'
import { Panel } from '../ui/Kpi'

const DEV_PHONE = '+79773639300'
const DEV_TG_URL = 'https://t.me/puholet'
const DEV_WA_URL = whatsappHref(DEV_PHONE) ?? 'https://wa.me/79773639300'
const DEV_MAX_URL = maxHref(DEV_PHONE) ?? 'https://max.ru/?phone=%2B79773639300'

const linkClass = 'text-gray-500 underline decoration-gray-300 underline-offset-2 hover:text-gray-700'

export default function LoginPage() {
  const { user, loading, login } = useAuth()
  const [loginName, setLoginName] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    document.title = 'Вход — СамоСтрой'
  }, [])

  if (!loading && user) return <Navigate to={homePathForUser(user)} replace />

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const res = await login(loginName, password)
    if (!res.ok) setError(res.error)
    setBusy(false)
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4 py-10">
      <Panel className="w-full max-w-md">
        <BrandLogo to={null} size="lg" />
        <h1 className="mt-4 text-sm font-semibold text-gray-900 sm:text-base">Вход</h1>
        <p className="text-xs text-gray-500">CRM ремонта · СамоСтрой</p>
        <form onSubmit={onSubmit} autoComplete="off" className="mt-6 space-y-4">
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-gray-500">Логин</span>
            <input
              name="login"
              className="block h-8 w-full rounded-md border border-gray-300 bg-white px-2 py-0 text-xs text-gray-900 shadow-sm focus:border-sky-400 focus:outline-none focus:ring-1 focus:ring-sky-400"
              value={loginName}
              onChange={(e) => setLoginName(e.target.value)}
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-gray-500">Пароль</span>
            <input
              type="password"
              name="password"
              className="block h-8 w-full rounded-md border border-gray-300 bg-white px-2 py-0 text-xs text-gray-900 shadow-sm focus:border-sky-400 focus:outline-none focus:ring-1 focus:ring-sky-400"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
            />
          </label>
          {error && <p className="text-xs text-red-600">{error}</p>}
          <button
            type="submit"
            disabled={busy || loading}
            className="btn-primary w-full"
          >
            {busy ? 'Вход…' : 'Войти'}
          </button>
          <p className="text-center text-xs leading-relaxed text-gray-400">
            Если не знаете как войти — напишите разработчику:{' '}
            <a className={linkClass} href={DEV_MAX_URL} target="_blank" rel="noreferrer">
              Max
            </a>
            {' · '}
            <a className={linkClass} href={DEV_WA_URL} target="_blank" rel="noreferrer">
              WhatsApp
            </a>
            {' · '}
            <a className={linkClass} href={DEV_TG_URL} target="_blank" rel="noreferrer">
              Telegram @puholet
            </a>
          </p>
        </form>
      </Panel>
    </div>
  )
}
