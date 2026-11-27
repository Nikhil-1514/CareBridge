import {
  Heart,
  LayoutDashboard,
  FileText,
  Building2,
  Users,
  Activity,
  ClipboardList,
  Stethoscope,
} from 'lucide-react'

export type NavPage = 'dashboard' | 'patients' | 'facilities' | 'referrals' | 'specialist' | 'diagnostics' | 'tasks'

interface SidebarProps {
  activePage: NavPage
  onNavigate: (page: NavPage) => void
  onOpenCreateReferral?: () => void
}

export default function Sidebar({ activePage, onNavigate }: SidebarProps) {
  const mainNavItems = [
    { id: 'dashboard' as NavPage, label: 'Dashboard', icon: LayoutDashboard },
    { id: 'referrals' as NavPage, label: 'Referrals', icon: FileText },
    { id: 'tasks' as NavPage, label: 'Follow-Up Tasks', icon: ClipboardList },
    { id: 'specialist' as NavPage, label: 'Specialists', icon: Stethoscope },
    { id: 'diagnostics' as NavPage, label: 'Diagnostics', icon: Activity },
    { id: 'patients' as NavPage, label: 'Patients', icon: Users },
    { id: 'facilities' as NavPage, label: 'Facilities', icon: Building2 },
  ]

  return (
    <aside className="flex w-64 flex-col border-r border-gray-200 bg-white">
      {/* Brand */}
      <div className="flex h-16 items-center gap-2.5 border-b border-gray-200 px-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-600 text-white shadow-sm">
          <Heart className="h-5 w-5 fill-white" />
        </div>
        <div>
          <span className="text-base font-bold tracking-tight text-gray-900">CareBridge</span>
          <span className="block text-[10px] font-medium uppercase tracking-wider text-teal-600">
            Rural Referral Loop
          </span>
        </div>
      </div>

      {/* Primary Navigation */}
      <div className="flex-1 overflow-y-auto px-3 py-4">
        <div className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-gray-400">
          Core Workflows
        </div>
        <nav className="space-y-1">
          {mainNavItems.map(({ id, label, icon: Icon }) => {
            const isActive = activePage === id
            return (
              <button
                key={id}
                type="button"
                onClick={() => onNavigate(id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-teal-50 text-teal-800 shadow-xs font-semibold'
                    : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
                }`}
              >
                <Icon
                  className={`h-4.5 w-4.5 ${
                    isActive ? 'text-teal-600' : 'text-gray-400'
                  }`}
                />
                <span>{label}</span>
              </button>
            )
          })}
        </nav>

        {/* Interoperability & Standards */}
        <div className="mt-6 mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-gray-400">
          Interoperability
        </div>
        <div className="rounded-lg border border-teal-100 bg-teal-50/60 p-3 text-xs text-teal-900 shadow-2xs">
          <div className="flex items-center gap-2 font-semibold text-teal-800">
            <FileText className="h-4 w-4 text-teal-600" />
            <span>FHIR R4 Export</span>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-teal-700">
            Export validated FHIR R4 bundles directly from referral detail sheets.
          </p>
        </div>
      </div>

      {/* Safety & Compliance Badge */}
      <div className="border-t border-gray-200 bg-gray-50/70 p-3.5">
        <div className="rounded-md border border-amber-200 bg-amber-50/80 p-2 text-center">
          <p className="text-[11px] font-semibold text-amber-800">Synthetic Data Only</p>
          <p className="mt-0.5 text-[10px] text-amber-700">
            No real PHI · Strictly informational workflow
          </p>
        </div>
      </div>
    </aside>
  )
}
