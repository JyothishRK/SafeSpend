import { lazy, Suspense, useEffect, type ReactNode } from 'react'
import { createBrowserRouter } from 'react-router-dom'
import { Skeleton } from '@/atoms/skeleton'
import AppShell from '@/app/AppShell'
import { MaintenanceGate } from '@/organisms/maintenance/MaintenanceGate'
import AuthLayout from '@/templates/AuthLayout'

const DashboardPage = lazy(() => import('@/pages/dashboard/DashboardPage'))
const CalendarPage = lazy(() => import('@/pages/calendar/CalendarPage'))
const AnalyticsPage = lazy(() => import('@/pages/analytics/AnalyticsPage'))
const CategoriesPage = lazy(() => import('@/pages/categories/CategoriesPage'))
const SearchPage = lazy(() => import('@/pages/search/SearchPage'))
const ProfilePage = lazy(() => import('@/pages/profile/ProfilePage'))
const WelcomePage = lazy(() => import('@/pages/onboarding/WelcomePage'))
const BudgetSetupPage = lazy(() => import('@/pages/onboarding/BudgetSetupPage'))
const LoginPage = lazy(() => import('@/pages/auth/LoginPage'))
const RegisterPage = lazy(() => import('@/pages/auth/RegisterPage'))
const ForgotPasswordPage = lazy(() => import('@/pages/auth/ForgotPasswordPage'))
const ResetPasswordPage = lazy(() => import('@/pages/auth/ResetPasswordPage'))
const NotFoundPage = lazy(() => import('@/pages/misc/NotFoundPage'))

function Titled({ title, children }: { title: string; children: ReactNode }) {
  useEffect(() => {
    document.title = `SafeSpend — ${title}`
  }, [title])
  return children
}

function page(node: ReactNode, title: string) {
  return (
    <Suspense
      fallback={
        <div className="space-y-4 p-4">
          <Skeleton className="h-44 rounded-card" />
          <Skeleton className="h-24 rounded-card" />
          <Skeleton className="h-24 rounded-card" />
        </div>
      }
    >
      <Titled title={title}>{node}</Titled>
    </Suspense>
  )
}

export const router = createBrowserRouter([
  {
    path: '/',
    element: <AppShell />,
    children: [
      { index: true, element: page(<DashboardPage />, 'Today') },
      { path: 'calendar', element: page(<CalendarPage />, 'Calendar') },
      { path: 'analytics', element: page(<AnalyticsPage />, 'Analytics') },
      { path: 'categories', element: page(<CategoriesPage />, 'Categories') },
      { path: 'search', element: page(<SearchPage />, 'Search') },
      { path: 'profile', element: page(<ProfilePage />, 'Profile') },
    ],
  },
  { path: '/welcome', element: page(<MaintenanceGate><WelcomePage /></MaintenanceGate>, 'Know what’s safe to spend today') },
  { path: '/setup', element: page(<BudgetSetupPage />, 'Set up your budget') },
  {
    element: <AuthLayout />,
    children: [
      { path: '/login', element: page(<LoginPage />, 'Log in') },
      { path: '/register', element: page(<RegisterPage />, 'Sign up') },
      { path: '/forgot-password', element: page(<ForgotPasswordPage />, 'Forgot password') },
      { path: '/reset-password', element: page(<ResetPasswordPage />, 'Reset password') },
    ],
  },
  { path: '*', element: page(<NotFoundPage />, 'Page not found') },
])
