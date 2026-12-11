import * as Tooltip from '@radix-ui/react-tooltip'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { lazy } from 'react'
import { useTranslation } from 'react-i18next'
import { createBrowserRouter, Outlet, RouterProvider } from 'react-router-dom'
import { AuthProvider, RequireAuth, RequireScreen } from './auth/auth'
import { AppShell } from './components/Chrome'
import { Toaster } from './components/toast'
import { ApiError } from './lib/api'
import LoginPage from './pages/LoginPage'

// Pages load on demand, so the sign-in screen stays light (charts and PDF code come later).
const DashboardPage = lazy(() => import('./pages/DashboardPage'))
const RiceEntryPage = lazy(() => import('./pages/RiceEntryPage'))
const ParaboilEntryPage = lazy(() => import('./pages/ParaboilEntryPage'))
const ReportsPage = lazy(() => import('./pages/ReportsPage'))
const ReportViewPage = lazy(() => import('./pages/ReportViewPage'))
const SettingsPage = lazy(() => import('./pages/SettingsPage'))
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'))
const OrgsPage = lazy(() => import('./pages/OrgsPage'))
const ActivityPage = lazy(() => import('./pages/ActivityPage'))
const PeoplePage = lazy(() => import('./pages/PeoplePage'))
const SupportUsersPage = lazy(() => import('./pages/SupportUsersPage'))
const AccessPage = lazy(() => import('./pages/AccessPage'))
const SampleCollectPage = lazy(() => import('./pages/SampleCollectPage'))
const SamplesPage = lazy(() => import('./pages/SamplesPage'))
const SampleReportPage = lazy(() => import('./pages/SampleReportPage'))
const CatalogPage = lazy(() => import('./pages/CatalogPage'))

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 20_000,
      retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
    },
  },
})

const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  {
    element: (
      <RequireAuth anyOrg>
        <AppShell />
      </RequireAuth>
    ),
    children: [
      {
        path: 'orgs',
        element: (
          <RequireAuth platform anyOrg>
            <OrgsPage />
          </RequireAuth>
        ),
      },
      {
        path: 'activity',
        element: (
          <RequireAuth dev anyOrg>
            <ActivityPage />
          </RequireAuth>
        ),
      },
      {
        path: 'access',
        element: (
          <RequireAuth dev anyOrg>
            <AccessPage />
          </RequireAuth>
        ),
      },
      {
        path: 'people',
        element: (
          <RequireAuth dev anyOrg>
            <PeoplePage />
          </RequireAuth>
        ),
      },
      {
        // Everything below works inside one organization (a dev admin must open one first).
        element: (
          <RequireAuth>
            <Outlet />
          </RequireAuth>
        ),
        children: [
      { index: true, element: <RequireScreen screens={['DASHBOARD']}><DashboardPage /></RequireScreen> },
      { path: 'rice', element: <RequireScreen screens={['RICE_ENTRY']}><RiceEntryPage /></RequireScreen> },
      { path: 'paraboil', element: <RequireScreen screens={['PARABOIL_ENTRY']}><ParaboilEntryPage /></RequireScreen> },
      { path: 'reports', element: <RequireScreen screens={['RICE_REPORTS', 'PARABOIL_REPORTS']}><ReportsPage /></RequireScreen> },
      { path: 'reports/rice', element: <RequireScreen screens={['RICE_REPORTS']}><ReportsPage fixedType="RICE" /></RequireScreen> },
      { path: 'reports/paraboil', element: <RequireScreen screens={['PARABOIL_REPORTS']}><ReportsPage fixedType="DRYER" /></RequireScreen> },
      { path: 'reports/rice/:id', element: <RequireScreen screens={['RICE_REPORTS', 'RICE_ENTRY']}><ReportViewPage type="RICE" /></RequireScreen> },
      { path: 'samples/collect', element: <RequireScreen screens={['SAMPLE_COLLECTION']}><SampleCollectPage /></RequireScreen> },
      { path: 'samples/report', element: <RequireScreen screens={['SAMPLE_REPORT']}><SampleReportPage /></RequireScreen> },
      { path: 'samples', element: <RequireScreen screens={['SAMPLES']}><SamplesPage /></RequireScreen> },
      { path: 'reports/paraboil/:id', element: <RequireScreen screens={['PARABOIL_REPORTS', 'PARABOIL_ENTRY']}><ReportViewPage type="DRYER" /></RequireScreen> },
      {
        path: 'settings',
        element: (
          <RequireAuth admin>
            <RequireScreen screens={['SETTINGS', 'USERS']}>
              <SettingsPage />
            </RequireScreen>
          </RequireAuth>
        ),
      },
          {
            path: 'support-users',
            element: (
              <RequireAuth support>
                <RequireScreen screens={['USERS']}>
                  <SupportUsersPage />
                </RequireScreen>
              </RequireAuth>
            ),
          },
          {
            path: 'catalog',
            element: (
              <RequireAuth platform>
                <RequireScreen screens={['CATALOG']}>
                  <CatalogPage />
                </RequireScreen>
              </RequireAuth>
            ),
          },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
])

function Notifications() {
  const { t } = useTranslation()
  return <Toaster closeLabel={t('common.close')} />
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <Tooltip.Provider delayDuration={250}>
          <RouterProvider router={router} />
          <Notifications />
        </Tooltip.Provider>
      </AuthProvider>
    </QueryClientProvider>
  )
}
