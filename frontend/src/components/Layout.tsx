import type { ReactNode } from 'react'
import Sidebar, { type NavPage } from './Sidebar'
import Header from './Header'
import type { DemoRole } from '../api/types'

interface LayoutProps {
  children: ReactNode
  activePage: NavPage
  demoRole: DemoRole
  onRoleChange: (role: DemoRole) => void
  onNavigate: (page: NavPage) => void
  onOpenCreateReferral: () => void
  onOpenSyncManager?: () => void
}

export default function Layout({
  children,
  activePage,
  demoRole,
  onRoleChange,
  onNavigate,
  onOpenCreateReferral,
  onOpenSyncManager,
}: LayoutProps) {
  return (
    <div className="flex h-screen bg-gray-50 antialiased">
      <Sidebar
        activePage={activePage}
        onNavigate={onNavigate}
        onOpenCreateReferral={onOpenCreateReferral}
      />
      <div className="flex flex-1 flex-col overflow-hidden">
        <Header
          activePage={activePage}
          demoRole={demoRole}
          onRoleChange={onRoleChange}
          onOpenCreateReferral={onOpenCreateReferral}
          onOpenSyncManager={onOpenSyncManager}
        />
        <main className="flex-1 overflow-y-auto p-6">{children}</main>
      </div>
    </div>
  )
}
