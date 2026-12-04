import { useEffect, useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { BrandLogo } from '../common/BrandLogo'
import { homePathForUser } from '../layout/routes'
import { Panel } from '../ui/Kpi'

export default function LoginPage() {
  const { user, loading, login } = useAuth()
  const [loginName, setLoginName] = useState('owner')
  const [password, setPassword] = useState('owner123')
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
        <form onSubmit={onSubmit} className="mt-6 space-y-4">
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-gray-500">Логин</span>
            <input
              className="block h-8 w-full rounded-md border border-gray-300 bg-white px-2 py-0 text-xs text-gray-900 shadow-sm focus:border-sky-400 focus:outline-none focus:ring-1 focus:ring-sky-400"
              value={loginName}
              onChange={(e) => setLoginName(e.target.value)}
              autoComplete="username"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-gray-500">Пароль</span>
            <input
              type="password"
              className="block h-8 w-full rounded-md border border-gray-300 bg-white px-2 py-0 text-xs text-gray-900 shadow-sm focus:border-sky-400 focus:outline-none focus:ring-1 focus:ring-sky-400"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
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
          <p className="text-center text-xs text-gray-400">
            Демо: owner / owner123 · developer / developer123 · foreman / foreman123
          </p>
        </form>
      </Panel>
    </div>
  )
}
