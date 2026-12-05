import { useEffect, useMemo, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  RiArrowLeftLine,
  RiBuilding2Fill,
  RiCloseLine,
  RiFileTextFill,
  RiGroupFill,
  RiIdCardFill,
  RiMapPinFill,
  RiMenuLine,
  RiBankCardFill,
  RiFolderFill,
  RiSettings3Fill,
  RiUserFill,
  RiLogoutBoxRLine,
  RiHistoryFill,
  type RemixiconComponentType,
} from '@remixicon/react'
import { useAuth } from '../../contexts/AuthContext'
import {
  PageHeaderProvider,
  usePageHeaderMetaSlot,
  usePageHeaderSlot,
} from '../../contexts/PageHeaderContext'
import type { ModuleKey } from '../../services/types'
import { loadClients } from '../../lib/clients'
import { BrandLogo } from '../common/BrandLogo'
import { CLIENT_SECTIONS } from '../clients/clientSections'
import { uiPageTitleCls } from '../documents/docUi'
import { homePathForUser, MVP_ROUTES, parseClientCardPath, routeTitle } from './routes'

type NavIcon = {
  Icon: RemixiconComponentType
  ink: string
}

const NAV_ICONS: Record<string, NavIcon> = {
  clients: { Icon: RiUserFill, ink: 'text-blue-600' },
  documents: { Icon: RiFileTextFill, ink: 'text-amber-600' },
  object_control: { Icon: RiBuilding2Fill, ink: 'text-blue-600' },
  updates: { Icon: RiHistoryFill, ink: 'text-sky-600' },
  security: { Icon: RiSettings3Fill, ink: 'text-rose-600' },
}

const SECTION_ICONS: Record<string, NavIcon> = {
  main: { Icon: RiUserFill, ink: 'text-blue-600' },
  passport: { Icon: RiIdCardFill, ink: 'text-indigo-600' },
  legal: { Icon: RiBankCardFill, ink: 'text-amber-600' },
  objects: { Icon: RiMapPinFill, ink: 'text-emerald-600' },
  team: { Icon: RiGroupFill, ink: 'text-violet-600' },
  docs: { Icon: RiFolderFill, ink: 'text-teal-600' },
}

function ColoredIcon({ ink, Icon }: NavIcon) {
  return <Icon className={`h-4 w-4 shrink-0 ${ink}`} aria-hidden />
}

const ROLE_LABEL: Record<string, string> = {
  owner: 'Владелец',
  developer: 'Разработчик',
  manager: 'Менеджер',
  seller: 'Продавец',
  foreman: 'Прораб',
  builder: 'Строитель',
  supervisor: 'Надзор',
  client: 'Клиент',
}

const linkCls = ({ isActive }: { isActive: boolean }) =>
  [
    'flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
    isActive ? 'bg-blue-50 text-blue-700' : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900',
  ].join(' ')

function GlobalNav({
  items,
  onNavigate,
}: {
  items: typeof MVP_ROUTES
  onNavigate?: () => void
}) {
  return (
    <nav className="flex flex-1 flex-col gap-1 px-3">
      {items.map((r) => {
        const conf = NAV_ICONS[r.module] ?? NAV_ICONS.documents
        return (
          <NavLink
            key={r.path}
            to={r.path}
            end={r.path === '/clients'}
            onClick={onNavigate}
            className={linkCls}
          >
            <ColoredIcon {...conf} />
            <span className="min-w-0 flex-1 truncate">{r.name}</span>
          </NavLink>
        )
      })}
    </nav>
  )
}

function ClientContextNav({
  clientId,
  clientName,
  onNavigate,
}: {
  clientId: string
  clientName: string
  onNavigate?: () => void
}) {
  return (
    <nav className="flex flex-1 flex-col gap-1 px-3">
      <NavLink to="/clients" end onClick={onNavigate} className={linkCls}>
        <RiArrowLeftLine className="h-4 w-4 shrink-0 text-gray-500" aria-hidden />
        К реестру
      </NavLink>
      <p className="mb-1 mt-4 truncate px-3 text-xs font-semibold uppercase tracking-wide text-gray-400">
        {clientName || 'Клиент'}
      </p>
      {CLIENT_SECTIONS.map((s) => {
        const conf = SECTION_ICONS[s.id]
        return (
          <NavLink
            key={s.id}
            to={`/clients/${clientId}/${s.id}`}
            onClick={onNavigate}
            className={linkCls}
          >
            <ColoredIcon {...conf} />
            {s.label}
          </NavLink>
        )
      })}
      <p className="mb-1 mt-4 px-3 text-xs font-semibold uppercase tracking-wide text-gray-400">
        Модули
      </p>
      <NavLink to="/documents" onClick={onNavigate} className={linkCls}>
        <ColoredIcon {...NAV_ICONS.documents} />
        Договоры
      </NavLink>
    </nav>
  )
}

const HEADER_H = 'h-14'

function AppShellInner() {
  const { user, logout, can } = useAuth()
  const location = useLocation()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [clientName, setClientName] = useState('')
  const headerActions = usePageHeaderSlot()
  const headerMeta = usePageHeaderMetaSlot()

  const card = parseClientCardPath(location.pathname)

  const routes = useMemo(
    () =>
      MVP_ROUTES.filter((r) => {
        if (r.module === 'security') return can('security' as ModuleKey)
        return can(r.module)
      }),
    [can],
  )

  useEffect(() => {
    setMobileOpen(false)
  }, [location.pathname])

  useEffect(() => {
    document.body.classList.toggle('samostroy-nav-lock', mobileOpen)
    return () => document.body.classList.remove('samostroy-nav-lock')
  }, [mobileOpen])

  useEffect(() => {
    if (!card) {
      setClientName('')
      return
    }
    const c = loadClients().find((x) => x.id === card.id)
    setClientName(c?.name ?? '')
  }, [card?.id, location.pathname])

  const title = routeTitle(location.pathname)

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className={`flex ${HEADER_H} shrink-0 items-center border-b border-gray-200 px-5`}>
        <BrandLogo to={user ? homePathForUser(user) : '/'} size="md" />
      </div>
      <div className="flex-1 overflow-y-auto py-4">
        {card ? (
          <>
            <p className="mb-2 px-5 text-xs font-semibold uppercase tracking-wide text-gray-400">
              Карточка клиента
            </p>
            <ClientContextNav
              clientId={card.id}
              clientName={clientName}
              onNavigate={() => setMobileOpen(false)}
            />
          </>
        ) : (
          <>
            <p className="mb-2 px-5 text-xs font-semibold uppercase tracking-wide text-gray-400">
              Меню
            </p>
            <GlobalNav items={routes} onNavigate={() => setMobileOpen(false)} />
          </>
        )}
      </div>
      <div className="border-t border-gray-200 p-4">
        <div className="mb-3">
          <p className="truncate text-xs font-semibold text-gray-900">{user?.name}</p>
          <p className="text-xs text-gray-500">{user ? ROLE_LABEL[user.role] ?? user.role : ''}</p>
        </div>
        <button
          type="button"
          onClick={logout}
          className="inline-flex h-8 w-full items-center justify-center gap-2 rounded-md border border-gray-200 bg-white px-2.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
        >
          <RiLogoutBoxRLine className="h-4 w-4" />
          Выйти
        </button>
      </div>
    </div>
  )

  return (
    <div className="min-h-dvh bg-gray-50 font-sans">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-gray-200 bg-white lg:block">
        {sidebar}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-gray-900/40"
            aria-label="Закрыть меню"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 flex w-[min(18rem,100vw)] max-w-full flex-col bg-white shadow-xl pt-[env(safe-area-inset-top)]">
            {sidebar}
          </aside>
        </div>
      )}

      <div className="min-w-0 lg:pl-64">
        {/*
          Desktop cross: sidebar brand + this row both use border-box h-14 with border-b
          *inside* the 56px box. Outer header border-b sat 1px lower → stair-step.
          <lg: hairline on the outer header so title+meta share one bottom edge.
        */}
        <header className="sticky top-0 z-20 bg-white max-lg:border-b max-lg:border-gray-200">
          <div className="flex min-h-14 w-full items-center gap-2 px-4 py-2 sm:h-14 sm:gap-3 sm:px-6 sm:py-0 lg:h-14 lg:border-b lg:border-gray-200 lg:px-8">
            <button
              type="button"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-gray-200 text-gray-600 lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Открыть меню"
            >
              {mobileOpen ? <RiCloseLine className="h-5 w-5" /> : <RiMenuLine className="h-5 w-5" />}
            </button>
            <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
              <h1 className={uiPageTitleCls}>
                {title}
              </h1>
              {headerMeta && (
                <div className="hidden min-w-0 max-w-[45%] truncate md:block">{headerMeta}</div>
              )}
              {headerActions && (
                <div className="ml-auto flex max-w-[55%] shrink-0 flex-wrap items-center justify-end gap-1.5 sm:max-w-none">
                  {headerActions}
                </div>
              )}
            </div>
          </div>
          {headerMeta && (
            <div className="border-t border-gray-100 px-4 pb-2 pt-1 md:hidden sm:px-6">
              <div className="min-w-0 truncate text-xs text-gray-600">{headerMeta}</div>
            </div>
          )}
        </header>

        <main className="min-w-0 overflow-x-clip px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}

export function AppShell() {
  return (
    <PageHeaderProvider>
      <AppShellInner />
    </PageHeaderProvider>
  )
}
