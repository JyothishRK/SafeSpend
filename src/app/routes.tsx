import { lazy, Suspense, type ReactNode } from 'react'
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

function page(node: ReactNode) {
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
      {node}
    </Suspense>
  )
}

export const router = createBrowserRouter([
  {
    path: '/',
    element: <AppLayout />,
    children: [
      { index: true, element: page(<DashboardPage />) },
      { path: 'calendar', element: page(<CalendarPage />) },
      { path: 'analytics', element: page(<AnalyticsPage />) },
      { path: 'categories', element: page(<CategoriesPage />) },
      { path: 'search', element: page(<SearchPage />) },
      { path: 'profile', element: page(<ProfilePage />) },
    ],
  },
  { path: '/welcome', element: page(<WelcomePage />) },
  { path: '/setup', element: page(<BudgetSetupPage />) },
  {
    element: <AuthLayout />,
    children: [
      { path: '/login', element: page(<LoginPage />) },
      { path: '/register', element: page(<RegisterPage />) },
      { path: '/forgot-password', element: page(<ForgotPasswordPage />) },
      { path: '/reset-password', element: page(<ResetPasswordPage />) },
    ],
  },
  { path: '*', element: page(<NotFoundPage />) },
])
