import { Wifi, WifiOff, PlusCircle, ShieldCheck, RefreshCw, Database } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { NavPage } from './Sidebar'
import type { DemoRole } from '../api/types'
import { getPendingSyncCount, subscribeSync } from '../sync/syncManager'

interface HeaderProps {
  activePage: NavPage
  demoRole: DemoRole
  onRoleChange: (role: DemoRole) => void
  onOpenCreateReferral?: () => void
  onOpenSyncManager?: () => void
}

const pageTitles: Record<NavPage, { title: string; subtitle: string }> = {
  dashboard: {
    title: 'Referral Operations Dashboard',
    subtitle: 'Overview of rural patient referrals and facility network status',
  },
  referrals: {
    title: 'Referral Coordination & Tracking',
    subtitle: 'Monitor, acknowledge, and disposition referral handoffs across secondary facilities',
  },
  specialist: {
    title: 'Specialist Clinical Review Workspace',
    subtitle: 'Review incoming referrals, provide structured clinical guidance, and recommend follow-up actions',
  },
  diagnostics: {
    title: 'Diagnostic Coordination & Availability',
    subtitle: 'Coordinate clinical diagnostics, track requests, and review facility capability reports',
  },
  tasks: {
    title: 'Follow-Up & Care Coordination Tasks',
    subtitle: 'Track frontline operational tasks, ASHA visits, diagnostic transport, and specialist clarifications',
  },
  patients: {
    title: 'Synthetic Patient Directory',
    subtitle: 'Demonstration synthetic clinical records for rural care coordination',
  },
  facilities: {
    title: 'Health Facility Network',
    subtitle: 'Available PHCs, CHCs, Sub-District and District Hospitals',
  },
}

export default function Header({
  activePage,
  demoRole,
  onRoleChange,
  onOpenCreateReferral,
  onOpenSyncManager,
}: HeaderProps) {
  const [online, setOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true)
  const [pendingSyncCount, setPendingSyncCount] = useState(0)

  useEffect(() => {
    const updateCount = () => {
      getPendingSyncCount()
        .then(setPendingSyncCount)
        .catch(() => {})
    }

    updateCount()
    const unsub = subscribeSync(updateCount)

    const on = () => {
      setOnline(true)
      updateCount()
    }
    const off = () => {
      setOnline(false)
      updateCount()
    }

    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      unsub()
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])

  const { title, subtitle } = pageTitles[activePage] || {
    title: 'CareBridge',
    subtitle: '',
  }

  return (
    <header className="flex h-16 items-center justify-between border-b border-gray-200 bg-white px-6">
      <div>
        <h1 className="text-lg font-semibold text-gray-900">{title}</h1>
        <p className="text-xs text-gray-500">{subtitle}</p>
      </div>

      <div className="flex items-center gap-3">
        {/* Simulated Demo Role Switcher */}
        <div className="flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50/70 px-2.5 py-1">
          <ShieldCheck className="h-4 w-4 text-teal-700 shrink-0" />
          <div className="flex flex-col text-left">
            <span className="text-[9px] font-semibold uppercase tracking-wider text-teal-800">
              Demo Workspace Actor
            </span>
            <select
              value={demoRole}
              onChange={(e) => onRoleChange(e.target.value as DemoRole)}
              className="bg-transparent text-xs font-bold text-teal-900 focus:outline-hidden cursor-pointer"
              title="Role switching is a simulated demo mechanism, not production authentication."
            >
              <option value="receiving_facility">Receiving Facility Desk (District Hospital)</option>
              <option value="frontline">Frontline Worker (ASHA / PHC)</option>
              <option value="specialist">Specialist Clinician (Secondary Facility)</option>
            </select>
          </div>
        </div>

        {/* Create Referral Quick Button */}
        {onOpenCreateReferral && (
          <button
            type="button"
            onClick={onOpenCreateReferral}
            className="flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-teal-700 transition-colors"
          >
            <PlusCircle className="h-4 w-4" />
            <span>New Referral</span>
          </button>
        )}

        {/* Connectivity & Offline Sync status */}
        <div className="flex items-center gap-2">
          {pendingSyncCount > 0 && (
            <button
              type="button"
              onClick={onOpenSyncManager}
              className="flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100 transition-colors shadow-xs animate-pulse"
              title="Click to open Sync Manager and view pending offline referrals"
            >
              <RefreshCw className="h-3 w-3 text-amber-600 animate-spin" />
              <span>{pendingSyncCount} Pending Sync</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenSyncManager}
            className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium border transition-colors ${
              online
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                : 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100'
            }`}
            title={
              online
                ? 'Local Network Connected • Click to manage local storage'
                : 'Offline Local Mode • Referrals saved in IndexedDB • Click to manage'
            }
          >
            {online ? (
              <Wifi className="h-3.5 w-3.5" />
            ) : (
              <WifiOff className="h-3.5 w-3.5" />
            )}
            <span>{online ? 'Online' : 'Offline'}</span>
            <Database className="h-3 w-3 ml-0.5 opacity-60" />
          </button>
        </div>
      </div>
    </header>
  )
}
