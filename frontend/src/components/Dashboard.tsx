import { useState, useEffect } from 'react'
import {
  Users,
  Building2,
  FileText,
  AlertTriangle,
  ArrowRight,
  Clock,
  RefreshCw,
  PlusCircle,
  Loader2,
  Activity,
  CheckSquare,
  Stethoscope,
} from 'lucide-react'
import { getPatients, getFacilities, getReferrals, getTaskStats, getDiagnosticRequests } from '../api/client'
import type { Patient, Facility, Referral, TaskStats, DiagnosticRequest } from '../api/types'
import type { NavPage } from './Sidebar'

interface DashboardProps {
  onNavigate: (page: NavPage) => void
  onOpenCreateReferral: () => void
}

const statusDisplay: Record<string, { label: string; color: string; bg: string }> = {
  created: { label: 'Created', color: 'text-blue-700', bg: 'bg-blue-50 border-blue-200' },
  awaiting_ack: { label: 'Awaiting Ack', color: 'text-amber-700', bg: 'bg-amber-50 border-amber-200' },
  acknowledged: { label: 'Acknowledged', color: 'text-purple-700', bg: 'bg-purple-50 border-purple-200' },
  attended: { label: 'Patient Attended', color: 'text-teal-700', bg: 'bg-teal-50 border-teal-200' },
  did_not_attend: { label: 'No-Show', color: 'text-rose-700', bg: 'bg-rose-50 border-rose-200' },
  redirected: { label: 'Redirected', color: 'text-sky-700', bg: 'bg-sky-50 border-sky-200' },
  awaiting_feedback: { label: 'Awaiting Feedback', color: 'text-orange-700', bg: 'bg-orange-50 border-orange-200' },
  clarification_needed: { label: 'Clarification Needed', color: 'text-amber-800', bg: 'bg-amber-100 border-amber-300' },
  feedback_received: { label: 'Feedback Received', color: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200' },
  follow_up: { label: 'Follow Up', color: 'text-indigo-700', bg: 'bg-indigo-50 border-indigo-200' },
  completed: { label: 'Completed', color: 'text-emerald-800', bg: 'bg-emerald-100 border-emerald-300' },
  cancelled: { label: 'Cancelled', color: 'text-gray-700', bg: 'bg-gray-100 border-gray-300' },
}

export default function Dashboard({ onNavigate, onOpenCreateReferral }: DashboardProps) {
  const [patients, setPatients] = useState<Patient[]>([])
  const [facilities, setFacilities] = useState<Facility[]>([])
  const [referrals, setReferrals] = useState<Referral[]>([])
  const [taskStats, setTaskStats] = useState<TaskStats | null>(null)
  const [diagnosticRequests, setDiagnosticRequests] = useState<DiagnosticRequest[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadData = async () => {
    setLoading(true)
    setError(null)
    try {
      const [pts, facs, refs, tStats, diagReqs] = await Promise.all([
        getPatients(),
        getFacilities(),
        getReferrals(),
        getTaskStats().catch(() => null),
        getDiagnosticRequests().catch(() => []),
      ])
      setPatients(pts)
      setFacilities(facs)
      setReferrals(refs)
      setTaskStats(tStats)
      setDiagnosticRequests(diagReqs)
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to connect to CareBridge backend on http://localhost:8000'
      )
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  // Derive exact counts from actual backend data
  const totalPatients = patients.length
  const totalFacilities = facilities.length
  const totalReferrals = referrals.length

  // Status breakdown
  const statusCounts: Record<string, number> = {}
  referrals.forEach((r) => {
    statusCounts[r.status] = (statusCounts[r.status] || 0) + 1
  })

  // Priority counts
  const emergencyCount = referrals.filter((r) => r.priority === 'emergency').length
  const urgentCount = referrals.filter((r) => r.priority === 'urgent').length
  const routineCount = referrals.filter((r) => r.priority === 'routine').length

  // Recent referrals (top 4)
  const recentReferrals = referrals.slice(0, 4)

  if (loading) {
    return (
      <div className="flex min-h-[400px] flex-col items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-teal-600" />
        <p className="mt-3 text-sm font-medium text-gray-500">
          Connecting to CareBridge backend API...
        </p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="mx-auto max-w-2xl rounded-xl border border-red-200 bg-red-50 p-6 text-center shadow-xs">
        <AlertTriangle className="mx-auto h-8 w-8 text-red-600" />
        <h3 className="mt-2 text-sm font-semibold text-red-900">Backend Connection Error</h3>
        <p className="mt-1 text-xs text-red-700">{error}</p>
        <button
          type="button"
          onClick={loadData}
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700 transition-colors"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Retry Connection</span>
        </button>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Hero Welcome Banner */}
      <div className="relative overflow-hidden rounded-xl bg-gradient-to-r from-teal-700 via-teal-600 to-emerald-600 p-6 text-white shadow-xs">
        <div className="relative z-10 flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-teal-800/60 px-3 py-0.5 text-[11px] font-medium text-teal-100 backdrop-blur-xs">
              <Activity className="h-3 w-3" />
              <span>Intermittent Connectivity Enabled · Synthetic Mode</span>
            </div>
            <h2 className="mt-2 text-2xl font-bold tracking-tight">CareBridge Referral Network</h2>
            <p className="mt-1 text-xs text-teal-100 max-w-2xl">
              Coordinating frontline village consultations with secondary community health centres,
              sub-district facilities, and district referral hospitals.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenCreateReferral}
              className="flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-teal-800 shadow-sm hover:bg-teal-50 transition-colors"
            >
              <PlusCircle className="h-4 w-4 text-teal-600" />
              <span>New Referral</span>
            </button>
            <button
              type="button"
              onClick={loadData}
              title="Refresh backend data"
              className="rounded-lg bg-teal-800/60 p-2 text-teal-100 hover:bg-teal-800 transition-colors"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Metric Cards Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Total Patients */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => onNavigate('patients')}
          onKeyDown={(e) => e.key === 'Enter' && onNavigate('patients')}
          className="group cursor-pointer rounded-xl border border-gray-200 bg-white p-5 shadow-xs transition-all hover:border-teal-300 hover:shadow-sm"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-gray-500">Synthetic Patients</span>
            <div className="rounded-lg bg-teal-50 p-2 text-teal-600 group-hover:bg-teal-100">
              <Users className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-gray-900">{totalPatients}</span>
            <span className="text-[11px] text-gray-400">active records</span>
          </div>
          <div className="mt-2 flex items-center text-[11px] font-medium text-teal-600 group-hover:text-teal-700">
            <span>View directory</span>
            <ArrowRight className="ml-1 h-3 w-3" />
          </div>
        </div>

        {/* Total Facilities */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => onNavigate('facilities')}
          onKeyDown={(e) => e.key === 'Enter' && onNavigate('facilities')}
          className="group cursor-pointer rounded-xl border border-gray-200 bg-white p-5 shadow-xs transition-all hover:border-teal-300 hover:shadow-sm"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-gray-500">Health Facilities</span>
            <div className="rounded-lg bg-blue-50 p-2 text-blue-600 group-hover:bg-blue-100">
              <Building2 className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-gray-900">{totalFacilities}</span>
            <span className="text-[11px] text-gray-400">PHC / CHC / DH</span>
          </div>
          <div className="mt-2 flex items-center text-[11px] font-medium text-blue-600 group-hover:text-blue-700">
            <span>View network</span>
            <ArrowRight className="ml-1 h-3 w-3" />
          </div>
        </div>

        {/* Total Referrals */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => onNavigate('referrals')}
          onKeyDown={(e) => e.key === 'Enter' && onNavigate('referrals')}
          className="group cursor-pointer rounded-xl border border-gray-200 bg-white p-5 shadow-xs transition-all hover:border-teal-300 hover:shadow-sm"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-gray-500">Total Referrals</span>
            <div className="rounded-lg bg-indigo-50 p-2 text-indigo-600 group-hover:bg-indigo-100">
              <FileText className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-gray-900">{totalReferrals}</span>
            <span className="text-[11px] text-gray-400">logged in audit log</span>
          </div>
          <div className="mt-2 flex items-center text-[11px] font-medium text-indigo-600 group-hover:text-indigo-700">
            <span>View referral loop</span>
            <ArrowRight className="ml-1 h-3 w-3" />
          </div>
        </div>

        {/* Critical / Urgent Triage */}
        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-gray-500">Clinician Priority</span>
            <div className="rounded-lg bg-amber-50 p-2 text-amber-600">
              <Clock className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 flex items-center gap-3">
            <div>
              <span className="text-lg font-bold text-red-600">{emergencyCount}</span>
              <span className="block text-[10px] text-gray-400">Emergency</span>
            </div>
            <div className="h-6 w-px bg-gray-200" />
            <div>
              <span className="text-lg font-bold text-amber-600">{urgentCount}</span>
              <span className="block text-[10px] text-gray-400">Urgent</span>
            </div>
            <div className="h-6 w-px bg-gray-200" />
            <div>
              <span className="text-lg font-bold text-emerald-600">{routineCount}</span>
              <span className="block text-[10px] text-gray-400">Routine</span>
            </div>
          </div>
          <p className="mt-2 text-[10px] text-gray-400">Clinician assigned priority</p>
        </div>
      </div>

      {/* Referrals by Status Breakdown */}
      <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between border-b border-gray-100 pb-3">
          <div>
            <h3 className="text-sm font-semibold text-gray-900">Referrals by Workflow Status</h3>
            <p className="text-[11px] text-gray-500">
              Tracking referral transition points across the rural loop
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('referrals')}
            className="text-xs font-medium text-teal-600 hover:text-teal-700"
          >
            All Referrals →
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {Object.entries(statusDisplay).map(([statusKey, meta]) => {
            const count = statusCounts[statusKey] || 0
            return (
              <div
                key={statusKey}
                onClick={() => onNavigate('referrals')}
                className={`cursor-pointer rounded-lg border p-3 text-center transition-all hover:shadow-xs ${meta.bg}`}
              >
                <p className={`text-xl font-bold ${meta.color}`}>{count}</p>
                <p className="mt-1 text-[11px] font-medium text-gray-700 truncate" title={meta.label}>
                  {meta.label}
                </p>
              </div>
            )
          })}
        </div>
      </div>

      {/* Care Coordination Workspaces */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {/* Follow-Up Tasks Overview */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => onNavigate('tasks')}
          onKeyDown={(e) => e.key === 'Enter' && onNavigate('tasks')}
          className="group cursor-pointer rounded-xl border border-gray-200 bg-white p-5 shadow-xs transition-all hover:border-teal-300 hover:shadow-sm"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-700">Follow-Up Coordination</span>
            <div className="rounded-lg bg-teal-50 p-2 text-teal-600 group-hover:bg-teal-100">
              <CheckSquare className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-gray-900">
              {taskStats ? taskStats.total : 0}
            </span>
            <span className="text-xs text-gray-500">total tasks</span>
          </div>
          <div className="mt-2 flex items-center gap-3 text-[11px] text-gray-500">
            <span>
              <strong className="text-teal-700">{taskStats?.open || 0}</strong> open
            </span>
            <span>·</span>
            <span>
              <strong className="text-amber-700">{taskStats?.overdue || 0}</strong> overdue
            </span>
            <span>·</span>
            <span>
              <strong className="text-emerald-700">{taskStats?.completed || 0}</strong> done
            </span>
          </div>
          <div className="mt-3 flex items-center text-xs font-medium text-teal-600 group-hover:text-teal-700">
            <span>Manage Tasks</span>
            <ArrowRight className="ml-1 h-3.5 w-3.5" />
          </div>
        </div>

        {/* Diagnostics Overview */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => onNavigate('diagnostics')}
          onKeyDown={(e) => e.key === 'Enter' && onNavigate('diagnostics')}
          className="group cursor-pointer rounded-xl border border-gray-200 bg-white p-5 shadow-xs transition-all hover:border-teal-300 hover:shadow-sm"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-700">Diagnostic Coordination</span>
            <div className="rounded-lg bg-blue-50 p-2 text-blue-600 group-hover:bg-blue-100">
              <Activity className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-gray-900">{diagnosticRequests.length}</span>
            <span className="text-xs text-gray-500">requisitions</span>
          </div>
          <div className="mt-2 flex items-center gap-3 text-[11px] text-gray-500">
            <span>
              <strong className="text-blue-700">
                {diagnosticRequests.filter((r) => r.status === 'requested' || r.status === 'scheduled').length}
              </strong> active
            </span>
            <span>·</span>
            <span>
              <strong className="text-emerald-700">
                {diagnosticRequests.filter((r) => r.status === 'completed').length}
              </strong> completed
            </span>
          </div>
          <div className="mt-3 flex items-center text-xs font-medium text-blue-600 group-hover:text-blue-700">
            <span>Diagnostics Hub</span>
            <ArrowRight className="ml-1 h-3.5 w-3.5" />
          </div>
        </div>

        {/* Specialist Triage Overview */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => onNavigate('specialist')}
          onKeyDown={(e) => e.key === 'Enter' && onNavigate('specialist')}
          className="group cursor-pointer rounded-xl border border-gray-200 bg-white p-5 shadow-xs transition-all hover:border-teal-300 hover:shadow-sm"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-700">Specialist Consultation</span>
            <div className="rounded-lg bg-purple-50 p-2 text-purple-600 group-hover:bg-purple-100">
              <Stethoscope className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-gray-900">
              {statusCounts['awaiting_feedback'] || 0}
            </span>
            <span className="text-xs text-gray-500">awaiting review</span>
          </div>
          <div className="mt-2 flex items-center gap-3 text-[11px] text-gray-500">
            <span>
              <strong className="text-amber-700">{statusCounts['clarification_needed'] || 0}</strong> need info
            </span>
            <span>·</span>
            <span>
              <strong className="text-emerald-700">{statusCounts['feedback_received'] || 0}</strong> advised
            </span>
          </div>
          <div className="mt-3 flex items-center text-xs font-medium text-purple-600 group-hover:text-purple-700">
            <span>Specialist Queue</span>
            <ArrowRight className="ml-1 h-3.5 w-3.5" />
          </div>
        </div>
      </div>

      {/* Recent Referrals Table */}
      <div className="rounded-xl border border-gray-200 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
          <div>
            <h3 className="text-sm font-semibold text-gray-900">Recent Referral Movements</h3>
            <p className="text-xs text-gray-500">Latest referrals captured and synced</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('referrals')}
            className="flex items-center gap-1 text-xs font-semibold text-teal-600 hover:text-teal-700"
          >
            <span>View All</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {recentReferrals.length === 0 ? (
          <div className="p-8 text-center text-xs text-gray-500">
            No referrals found in the system. Use "+ New Referral" to create one.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-gray-100 bg-gray-50/70 text-[11px] font-semibold text-gray-500 uppercase tracking-wider">
                <tr>
                  <th className="px-6 py-3">Patient</th>
                  <th className="px-6 py-3">Referral Route</th>
                  <th className="px-6 py-3">Reason</th>
                  <th className="px-6 py-3">Priority</th>
                  <th className="px-6 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {recentReferrals.map((ref) => {
                  const statusMeta = statusDisplay[ref.status] || {
                    label: ref.status,
                    color: 'text-gray-700',
                    bg: 'bg-gray-100 border-gray-200',
                  }
                  return (
                    <tr
                      key={ref.id}
                      onClick={() => onNavigate('referrals')}
                      className="cursor-pointer hover:bg-gray-50/80 transition-colors"
                    >
                      <td className="px-6 py-3.5 font-medium text-gray-900">
                        {ref.patient ? (
                          <div>
                            <span className="font-semibold">{ref.patient.name}</span>
                            <span className="block text-[10px] text-gray-400">
                              {ref.patient.synthetic_id} · {ref.patient.village || 'Rural'}
                            </span>
                          </div>
                        ) : (
                          <span className="text-gray-400">Patient ID: {ref.patient_id.slice(0, 8)}...</span>
                        )}
                      </td>
                      <td className="px-6 py-3.5 text-gray-600">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate max-w-[130px]" title={ref.source_facility?.name}>
                            {ref.source_facility?.name || 'Origin'}
                          </span>
                          <span className="text-gray-400">→</span>
                          <span className="font-medium text-gray-900 truncate max-w-[130px]" title={ref.destination_facility?.name}>
                            {ref.destination_facility?.name || 'Destination'}
                          </span>
                        </div>
                      </td>
                      <td className="px-6 py-3.5 text-gray-700 max-w-[240px] truncate" title={ref.reason}>
                        {ref.reason}
                      </td>
                      <td className="px-6 py-3.5">
                        <span
                          className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            ref.priority === 'emergency'
                              ? 'bg-red-50 text-red-700 border border-red-200'
                              : ref.priority === 'urgent'
                              ? 'bg-amber-50 text-amber-700 border border-amber-200'
                              : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          }`}
                        >
                          {ref.priority.toUpperCase()}
                        </span>
                      </td>
                      <td className="px-6 py-3.5">
                        <span
                          className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-medium border ${statusMeta.bg} ${statusMeta.color}`}
                        >
                          {statusMeta.label}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
