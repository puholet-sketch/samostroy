import type { ModuleKey, User } from '../../services/types'
import { loadClients } from '../../lib/clients'
import { getReleaseById } from '../../lib/changelog'

export type NavRoute = {
  path: string
  name: string
  module: ModuleKey
}

export const MVP_ROUTES: NavRoute[] = [
  { path: '/clients', name: 'Клиенты', module: 'clients' },
  { path: '/documents', name: 'Договоры', module: 'documents' },
  { path: '/control', name: 'Контроль объекта', module: 'object_control' },
  { path: '/updates', name: 'Обновления', module: 'updates' },
  /** Права модуля `security`; UI — раздел «Настройки» */
  { path: '/settings/security', name: 'Настройки', module: 'security' },
]

const CLIENT_CARD_RE = /^\/clients\/([^/]+)(?:\/([^/]+))?$/

export function parseClientCardPath(pathname: string): { id: string; section: string } | null {
  const m = pathname.match(CLIENT_CARD_RE)
  if (!m) return null
  if (pathname === '/clients') return null
  return { id: m[1], section: m[2] || 'main' }
}

export function routeTitle(pathname: string): string {
  const card = parseClientCardPath(pathname)
  if (card) {
    const clients = loadClients()
    const c = clients.find((x) => x.id === card.id)
    if (c?.name) return c.name
    return 'Карточка клиента'
  }
  const releaseMatch = pathname.match(/^\/updates\/([^/]+)\/?$/)
  if (releaseMatch) {
    const rel = getReleaseById(releaseMatch[1])
    return rel?.title ?? 'Обновления'
  }
  if (pathname.startsWith('/control/report/')) return 'Отчёт по объекту'
  if (pathname === '/documents') return 'Договоры'
  if (pathname.startsWith('/documents/')) {
    if (pathname.includes('/design')) return 'Договор дизайна'
    if (pathname.includes('/repair')) return 'Договор ремонта'
    if (pathname.includes('/acts')) return 'Акты выполненных работ'
    if (pathname.includes('/smeta')) return 'Смета без договора'
    if (pathname.includes('/furniture')) return 'Мебелировка'
    if (pathname.includes('/registry')) return 'Договоры'
  }
  const hit = MVP_ROUTES.find(
    (r) => pathname === r.path || (r.path !== '/' && pathname.startsWith(`${r.path}/`)),
  )
  return hit?.name ?? 'СамоСтрой'
}

/** Стартовый раздел после входа */
export function homePathForUser(user: User): string {
  if (user.role === 'foreman') return '/control'
  if (user.role === 'manager') return '/clients'
  if (user.role === 'developer') return '/updates'
  const mods = user.allowedModules
  if (mods && mods.length === 1) {
    const hit = MVP_ROUTES.find((r) => r.module === mods[0])
    if (hit) return hit.path
  }
  if (mods && !mods.includes('clients')) {
    const hit = MVP_ROUTES.find((r) => mods.includes(r.module))
    if (hit) return hit.path
  }
  return '/clients'
}
