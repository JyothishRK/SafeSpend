import { Outlet } from 'react-router-dom'
import { MaintenanceGate } from '@/organisms/maintenance/MaintenanceGate'

export default function AuthLayout() {
  return (
    <MaintenanceGate>
      <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-10">
        <div className="mb-12 flex items-center gap-2.5">
          <img src="/favicon.svg" alt="" className="size-8 rounded-lg" />
          <span className="text-[15px] font-semibold tracking-[-0.01em]">SafeSpend</span>
        </div>
        <Outlet />
      </div>
    </MaintenanceGate>
  )
}
