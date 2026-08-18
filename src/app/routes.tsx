import { lazy, Suspense, useEffect, type ReactNode } from 'react'
import { createBrowserRouter } from 'react-router-dom'
import { Skeleton } from '@/components/ui/skeleton'
import AppLayout from '@/layouts/AppLayout'
import AuthLayout from '@/layouts/AuthLayout'

const DashboardPage = lazy(() => import('@/features/dashboard/DashboardPage'))
const CalendarPage = lazy(() => import('@/features/calendar/CalendarPage'))
const AnalyticsPage = lazy(() => import('@/features/analytics/AnalyticsPage'))
const CategoriesPage = lazy(() => import('@/features/categories/CategoriesPage'))
const SearchPage = lazy(() => import('@/features/search/SearchPage'))
const ProfilePage = lazy(() => import('@/features/profile/ProfilePage'))
const WelcomePage = lazy(() => import('@/features/onboarding/WelcomePage'))
const BudgetSetupPage = lazy(() => import('@/features/onboarding/BudgetSetupPage'))
const LoginPage = lazy(() => import('@/features/auth/LoginPage'))
const RegisterPage = lazy(() => import('@/features/auth/RegisterPage'))
const ForgotPasswordPage = lazy(() => import('@/features/auth/ForgotPasswordPage'))
const ResetPasswordPage = lazy(() => import('@/features/auth/ResetPasswordPage'))
const NotFoundPage = lazy(() => import('@/features/misc/NotFoundPage'))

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
    element: <AppLayout />,
    children: [
      { index: true, element: page(<DashboardPage />, 'Today') },
      { path: 'calendar', element: page(<CalendarPage />, 'Calendar') },
      { path: 'analytics', element: page(<AnalyticsPage />, 'Analytics') },
      { path: 'categories', element: page(<CategoriesPage />, 'Categories') },
      { path: 'search', element: page(<SearchPage />, 'Search') },
      { path: 'profile', element: page(<ProfilePage />, 'Profile') },
    ],
  },
  { path: '/welcome', element: page(<WelcomePage />, 'Welcome') },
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
