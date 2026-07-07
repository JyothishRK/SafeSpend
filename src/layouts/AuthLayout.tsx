import { Outlet } from 'react-router-dom'

export default function AuthLayout() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-10">
      <div className="mb-8 flex items-center gap-3">
        <img src="/favicon.svg" alt="" className="size-10 rounded-xl" />
        <span className="text-xl font-bold tracking-tight">SafeSpend</span>
      </div>
      <Outlet />
    </div>
  )
}
