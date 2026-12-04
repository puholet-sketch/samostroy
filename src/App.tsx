import { lazy, Suspense, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './contexts/AuthContext'
import { NotificationsProvider } from './contexts/NotificationsContext'
import { ProtectedRoute } from './components/common/ProtectedRoute'
import { AppShell } from './components/layout/AppShell'
import LoginPage from './components/auth/LoginPage'
import { useAuth } from './contexts/AuthContext'
import { homePathForUser } from './components/layout/routes'

const ClientsListPage = lazy(() => import('./components/clients/ClientsListPage'))
const ClientCardPage = lazy(() => import('./components/clients/ClientCardPage'))
const DocumentsHub = lazy(() => import('./components/documents/DocumentsHub'))
const DesignWizardPage = lazy(() => import('./components/documents/DesignWizardPage'))
const RepairWizardPage = lazy(() => import('./components/documents/RepairWizardPage'))
const ActsWizardPage = lazy(() => import('./components/documents/ActsWizardPage'))
const FurnitureStubPage = lazy(() => import('./components/documents/FurnitureStubPage'))
const SmetaWizardPage = lazy(() => import('./components/documents/SmetaWizardPage'))
const DocRegistryPage = lazy(() => import('./components/documents/DocRegistryPage'))
const ObjectControlPage = lazy(() => import('./components/control/ObjectControlPage'))
const PeriodReportPage = lazy(() => import('./components/control/PeriodReportPage'))
const WeeklyPackPage = lazy(() => import('./components/control/WeeklyPackPage'))
const PublicReportPage = lazy(() => import('./components/control/PublicReportPage'))
const SecurityPage = lazy(() => import('./components/security/SecurityPage'))
const UpdatesPage = lazy(() => import('./components/updates/UpdatesPage'))
const ReleaseDetailPage = lazy(() => import('./components/updates/ReleaseDetailPage'))
const FeedbackInboxPage = lazy(() => import('./components/feedback/FeedbackInboxPage'))

function PageFallback() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center px-4 py-10">
      <p className="text-xs text-gray-500">Загрузка…</p>
    </div>
  )
}

function Lazy({ children }: { children: ReactNode }) {
  return <Suspense fallback={<PageFallback />}>{children}</Suspense>
}

function HomeRedirect() {
  const { user } = useAuth()
  const to = user ? homePathForUser(user) : '/clients'
  return <Navigate to={to} replace />
}

/** Сводный / история ремонта — не для прораба */
function DenyForeman({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()
  if (user?.role === 'foreman') return <Navigate to="/control" replace />
  return <>{children}</>
}

export default function App() {
  return (
    <AuthProvider>
      <NotificationsProvider>
        <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            {/* Публичная форма отчёта — без авторизации */}
            <Route
              path="/report/:token"
              element={
                <Lazy>
                  <PublicReportPage />
                </Lazy>
              }
            />
            {/* Сводный отчёт — без AppShell, удобно печатать в PDF */}
            <Route
              path="/control/period-report"
              element={
                <ProtectedRoute module="object_control">
                  <DenyForeman>
                    <Lazy>
                      <PeriodReportPage />
                    </Lazy>
                  </DenyForeman>
                </ProtectedRoute>
              }
            />
            <Route
              path="/control/weekly-pack"
              element={
                <ProtectedRoute module="object_control">
                  <DenyForeman>
                    <Lazy>
                      <WeeklyPackPage />
                    </Lazy>
                  </DenyForeman>
                </ProtectedRoute>
              }
            />
            <Route
              element={
                <ProtectedRoute>
                  <AppShell />
                </ProtectedRoute>
              }
            >
              <Route index element={<HomeRedirect />} />
              <Route
                path="/clients"
                element={
                  <ProtectedRoute module="clients">
                    <Lazy>
                      <ClientsListPage />
                    </Lazy>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/clients/:id"
                element={
                  <ProtectedRoute module="clients">
                    <Lazy>
                      <ClientCardPage />
                    </Lazy>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/clients/:id/:section"
                element={
                  <ProtectedRoute module="clients">
                    <Lazy>
                      <ClientCardPage />
                    </Lazy>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/calculator"
                element={<Navigate to="/documents/repair" replace />}
              />
              <Route
                path="/documents"
                element={
                  <ProtectedRoute module="documents">
                    <Lazy>
                      <DocumentsHub />
                    </Lazy>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/documents/design"
                element={
                  <ProtectedRoute module="documents">
                    <Lazy>
                      <DesignWizardPage />
                    </Lazy>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/documents/repair"
                element={
                  <ProtectedRoute module="documents">
                    <Lazy>
                      <RepairWizardPage />
                    </Lazy>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/documents/acts"
                element={
                  <ProtectedRoute module="documents">
                    <Lazy>
                      <ActsWizardPage />
                    </Lazy>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/documents/smeta"
                element={
                  <ProtectedRoute module="documents">
                    <Lazy>
                      <SmetaWizardPage />
                    </Lazy>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/documents/furniture"
                element={
                  <ProtectedRoute module="documents">
                    <Lazy>
                      <FurnitureStubPage />
                    </Lazy>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/documents/registry"
                element={
                  <ProtectedRoute module="documents">
                    <Lazy>
                      <DocRegistryPage />
                    </Lazy>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/control"
                element={
                  <ProtectedRoute module="object_control">
                    <Lazy>
                      <ObjectControlPage />
                    </Lazy>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/control/report/:token"
                element={
                  <ProtectedRoute module="object_control">
                    <Lazy>
                      <PublicReportPage />
                    </Lazy>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/feedback"
                element={
                  <ProtectedRoute module="feedback">
                    <Lazy>
                      <FeedbackInboxPage />
                    </Lazy>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/updates"
                element={
                  <ProtectedRoute module="updates">
                    <Lazy>
                      <UpdatesPage />
                    </Lazy>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/updates/:releaseId"
                element={
                  <ProtectedRoute module="updates">
                    <Lazy>
                      <ReleaseDetailPage />
                    </Lazy>
                  </ProtectedRoute>
                }
              />
              <Route path="/settings" element={<Navigate to="/settings/security" replace />} />
              <Route
                path="/settings/security"
                element={
                  <ProtectedRoute module="security">
                    <Lazy>
                      <SecurityPage />
                    </Lazy>
                  </ProtectedRoute>
                }
              />
              <Route path="/security" element={<Navigate to="/settings/security" replace />} />
            </Route>
            <Route path="*" element={<HomeRedirect />} />
          </Routes>
        </BrowserRouter>
      </NotificationsProvider>
    </AuthProvider>
  )
}
