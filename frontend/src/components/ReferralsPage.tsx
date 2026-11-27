import { useState, useEffect } from 'react'
import {
  FileText,
  Search,
  PlusCircle,
  AlertCircle,
  Loader2,
  ArrowRight,
  RefreshCw,
  History,
  X,
  CheckCircle,
  CheckCircle2,
  XCircle,
  CornerDownRight,
  Send,
  Building2,
  UserCheck,
  Activity,
  RotateCw,
  Database,
  ClipboardList,
  FileCode,
  Download,
  Copy,
  Check,
} from 'lucide-react'
import {
  getSyncQueue,
  getReferralDrafts,
  processSyncQueue,
  retryQueueItem,
  subscribeSync,
} from '../sync/syncManager'
import type { SyncQueueItem, LocalReferralDraft } from '../db/careBridgeDb'
import {
  getReferrals,
  getReferral,
  getReferralTimeline,
  getFacilities,
  acknowledgeReferral,
  recordAttendance,
  recordDisposition,
  generateEventId,
  createTask,
  exportReferralFhir,
  ApiError,
} from '../api/client'
import type {
  Referral,
  ReferralEvent,
  ReferralPriority,
  ReferralStatus,
  OperationalDispositionType,
  Facility,
  DemoRole,
  TaskPriority,
  TaskRole,
  TaskType,
} from '../api/types'

interface ReferralsPageProps {
  demoRole?: DemoRole
  onOpenCreateReferral: () => void
}

const statusBadges: Record<ReferralStatus, { label: string; bg: string; text: string }> = {
  created: { label: 'Created', bg: 'bg-blue-50 border-blue-200', text: 'text-blue-800' },
  awaiting_ack: { label: 'Awaiting Ack', bg: 'bg-amber-50 border-amber-200', text: 'text-amber-800' },
  acknowledged: { label: 'Acknowledged', bg: 'bg-purple-50 border-purple-200', text: 'text-purple-800' },
  attended: { label: 'Patient Attended', bg: 'bg-teal-50 border-teal-200', text: 'text-teal-800' },
  did_not_attend: { label: 'No-Show', bg: 'bg-rose-50 border-rose-200', text: 'text-rose-800' },
  redirected: { label: 'Redirected', bg: 'bg-sky-50 border-sky-200', text: 'text-sky-800' },
  awaiting_feedback: { label: 'Awaiting Feedback', bg: 'bg-orange-50 border-orange-200', text: 'text-orange-800' },
  clarification_needed: { label: 'Clarification Needed', bg: 'bg-amber-100 border-amber-300', text: 'text-amber-900' },
  feedback_received: { label: 'Feedback Received', bg: 'bg-emerald-50 border-emerald-200', text: 'text-emerald-800' },
  follow_up: { label: 'Follow Up', bg: 'bg-indigo-50 border-indigo-200', text: 'text-indigo-800' },
  completed: { label: 'Completed', bg: 'bg-emerald-100 border-emerald-300', text: 'text-emerald-900' },
  cancelled: { label: 'Cancelled', bg: 'bg-gray-100 border-gray-300', text: 'text-gray-700' },
}

const priorityBadges: Record<ReferralPriority, { label: string; bg: string; text: string }> = {
  emergency: { label: 'Emergency', bg: 'bg-red-50 border-red-200', text: 'text-red-700' },
  urgent: { label: 'Urgent', bg: 'bg-amber-50 border-amber-200', text: 'text-amber-700' },
  routine: { label: 'Routine', bg: 'bg-emerald-50 border-emerald-200', text: 'text-emerald-700' },
}

export default function ReferralsPage({
  demoRole = 'receiving_facility',
  onOpenCreateReferral,
}: ReferralsPageProps) {
  const [referrals, setReferrals] = useState<Referral[]>([])
  const [facilities, setFacilities] = useState<Facility[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Filters
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('ALL')
  const [priorityFilter, setPriorityFilter] = useState<string>('ALL')

  // Offline Sync & Local Queue (Stage 7)
  const [localQueue, setLocalQueue] = useState<SyncQueueItem[]>([])
  const [localDrafts, setLocalDrafts] = useState<LocalReferralDraft[]>([])
  const [syncingOffline, setSyncingOffline] = useState(false)

  // Timeline / Detail Drawer
  const [selectedReferral, setSelectedReferral] = useState<Referral | null>(null)
  const [timelineEvents, setTimelineEvents] = useState<ReferralEvent[]>([])
  const [loadingTimeline, setLoadingTimeline] = useState(false)
  const [timelineError, setTimelineError] = useState<string | null>(null)

  // Stage 4 Action Form States
  const [ackNotes, setAckNotes] = useState('')
  const [isAcking, setIsAcking] = useState(false)

  const [attAttended, setAttAttended] = useState(true)
  const [attNotes, setAttNotes] = useState('')
  const [isRecordingAtt, setIsRecordingAtt] = useState(false)

  const [dispType, setDispType] = useState<OperationalDispositionType>('assessed')
  const [dispNotes, setDispNotes] = useState('')
  const [dispRedirectId, setDispRedirectId] = useState('')
  const [isRecordingDisp, setIsRecordingDisp] = useState(false)

  // Action feedback message in drawer
  const [actionSuccess, setActionSuccess] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  // Stage 8 Follow-up task inline creation in referral detail
  const [isAddingTask, setIsAddingTask] = useState(false)
  const [taskTitle, setTaskTitle] = useState('')
  const [taskDesc, setTaskDesc] = useState('')
  const [taskType, setTaskType] = useState<TaskType>('patient_followup')
  const [taskPriority, setTaskPriority] = useState<TaskPriority>('routine')
  const [taskRole, setTaskRole] = useState<TaskRole>('asha_worker')
  const [taskActorName, setTaskActorName] = useState('Sunita Devi (ASHA)')
  const [taskDueDate, setTaskDueDate] = useState('')
  const [taskSubmitting, setTaskSubmitting] = useState(false)
  const [taskError, setTaskError] = useState<string | null>(null)

  const handleCreateReferralTask = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedReferral || !taskTitle.trim()) return
    setTaskSubmitting(true)
    setTaskError(null)
    try {
      await createTask({
        referral_id: selectedReferral.id,
        title: taskTitle.trim(),
        description: taskDesc.trim() || undefined,
        task_type: taskType,
        priority: taskPriority,
        assigned_actor_role: taskRole,
        assigned_actor_name: taskActorName.trim() || undefined,
        due_date: taskDueDate || undefined,
        event_id: generateEventId(),
      })
      const updatedDetail = await getReferral(selectedReferral.id)
      setSelectedReferral(updatedDetail)
      await refreshTimeline(selectedReferral.id)
      setIsAddingTask(false)
      setTaskTitle('')
      setTaskDesc('')
      setTaskDueDate('')
      setActionSuccess('Follow-up task created and audit event appended to timeline.')
    } catch (err: unknown) {
      setTaskError(err instanceof ApiError ? err.message : 'Failed to create task')
    } finally {
      setTaskSubmitting(false)
    }
  }

  // Stage 9 FHIR R4 Export State
  const [fhirModalOpen, setFhirModalOpen] = useState(false)
  const [fhirBundle, setFhirBundle] = useState<Record<string, any> | null>(null)
  const [fhirLoading, setFhirLoading] = useState(false)
  const [fhirError, setFhirError] = useState<string | null>(null)
  const [fhirCopied, setFhirCopied] = useState(false)

  const handleOpenFhirExport = async (referralId: string) => {
    setFhirModalOpen(true)
    setFhirLoading(true)
    setFhirError(null)
    setFhirBundle(null)
    setFhirCopied(false)
    try {
      const bundle = await exportReferralFhir(referralId)
      setFhirBundle(bundle)
    } catch (err: unknown) {
      setFhirError(err instanceof ApiError ? err.message : 'Failed to export FHIR R4 Bundle')
    } finally {
      setFhirLoading(false)
    }
  }

  const handleCopyFhir = async () => {
    if (!fhirBundle) return
    try {
      await navigator.clipboard.writeText(JSON.stringify(fhirBundle, null, 2))
      setFhirCopied(true)
      setTimeout(() => setFhirCopied(false), 2000)
    } catch {
      // Fallback
    }
  }

  const handleDownloadFhir = () => {
    if (!fhirBundle) return
    const jsonStr = JSON.stringify(fhirBundle, null, 2)
    const blob = new Blob([jsonStr], { type: 'application/fhir+json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `carebridge-fhir-bundle-${fhirBundle.id || 'referral'}.json`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  const loadData = async () => {
    setLoading(true)
    setError(null)
    try {
      const [refs, facs, qItems, dItems] = await Promise.all([
        getReferrals().catch(() => []),
        getFacilities().catch(() => []),
        getSyncQueue().catch(() => []),
        getReferralDrafts().catch(() => []),
      ])
      setReferrals(refs)
      setFacilities(facs)
      setLocalQueue(qItems)
      setLocalDrafts(dItems)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to fetch referrals from server')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
    const unsub = subscribeSync(() => {
      getSyncQueue().then(setLocalQueue).catch(() => {})
      getReferralDrafts().then(setLocalDrafts).catch(() => {})
    })
    return () => unsub()
  }, [])

  const refreshTimeline = async (referralId: string) => {
    try {
      const events = await getReferralTimeline(referralId)
      setTimelineEvents(events)
    } catch {
      // Ignore background refresh failure
    }
  }

  // View details and fetch timeline
  const handleSelectReferral = async (ref: Referral) => {
    setSelectedReferral(ref)
    setTimelineEvents([])
    setLoadingTimeline(true)
    setTimelineError(null)
    setActionSuccess(null)
    setActionError(null)

    // Reset action form states
    setAckNotes('')
    setAttAttended(true)
    setAttNotes('')
    setDispType(ref.attendance_status === 'no_show' ? 'did_not_attend' : 'assessed')
    setDispNotes('')
    setDispRedirectId(facilities[0]?.id || '')

    try {
      const [fullDetail, events] = await Promise.all([
        getReferral(ref.id),
        getReferralTimeline(ref.id),
      ])
      setSelectedReferral(fullDetail)
      setTimelineEvents(events)
    } catch (err: unknown) {
      setTimelineError(
        err instanceof Error ? err.message : 'Could not retrieve referral event timeline'
      )
    } finally {
      setLoadingTimeline(false)
    }
  }

  // -------------------------------------------------------------------------
  // Receiving Facility Actions
  // -------------------------------------------------------------------------

  // 1. Acknowledge
  const handleAcknowledge = async () => {
    if (!selectedReferral || isAcking) return
    setIsAcking(true)
    setActionSuccess(null)
    setActionError(null)

    try {
      const updated = await acknowledgeReferral(selectedReferral.id, {
        notes: ackNotes.trim(),
        actor_name: `Desk Coordinator (${demoRole})`,
        event_id: generateEventId(),
      })
      setSelectedReferral(updated)
      setActionSuccess('Referral receipt acknowledged. Destination bed & clinic notified.')
      setAckNotes('')
      await refreshTimeline(updated.id)
      await loadData()
    } catch (err: unknown) {
      setActionError(err instanceof ApiError ? err.detail : 'Failed to acknowledge referral')
    } finally {
      setIsAcking(false)
    }
  }

  // 2. Attendance
  const handleAttendance = async () => {
    if (!selectedReferral || isRecordingAtt) return
    setIsRecordingAtt(true)
    setActionSuccess(null)
    setActionError(null)

    try {
      const updated = await recordAttendance(selectedReferral.id, {
        attended: attAttended,
        notes: attNotes.trim(),
        actor_name: `Triage Officer (${demoRole})`,
        event_id: generateEventId(),
      })
      setSelectedReferral(updated)
      setActionSuccess(
        attAttended
          ? 'Patient arrival successfully recorded. Ready for operational disposition.'
          : 'Patient marked as No-Show. Closed or ready for disposition.'
      )
      setAttNotes('')
      if (!attAttended) {
        setDispType('did_not_attend')
      }
      await refreshTimeline(updated.id)
      await loadData()
    } catch (err: unknown) {
      setActionError(err instanceof ApiError ? err.detail : 'Failed to record patient attendance')
    } finally {
      setIsRecordingAtt(false)
    }
  }

  // 3. Disposition
  const handleDisposition = async () => {
    if (!selectedReferral || isRecordingDisp) return
    if (!dispNotes.trim()) {
      setActionError('Please enter clinical/operational notes for the disposition.')
      return
    }

    setIsRecordingDisp(true)
    setActionSuccess(null)
    setActionError(null)

    try {
      const updated = await recordDisposition(selectedReferral.id, {
        disposition_type: dispType,
        notes: dispNotes.trim(),
        redirect_facility_id: dispType === 'redirected' ? dispRedirectId : undefined,
        actor_name: `Medical Officer (${demoRole})`,
        event_id: generateEventId(),
      })
      setSelectedReferral(updated)
      setActionSuccess('Operational disposition recorded and immutable event logged in audit trail.')
      setDispNotes('')
      await refreshTimeline(updated.id)
      await loadData()
    } catch (err: unknown) {
      setActionError(err instanceof ApiError ? err.detail : 'Failed to record disposition')
    } finally {
      setIsRecordingDisp(false)
    }
  }

  // Filter referrals
  const filteredReferrals = referrals.filter((r) => {
    const q = searchQuery.toLowerCase().trim()
    const matchesSearch =
      !q ||
      r.reason.toLowerCase().includes(q) ||
      (r.patient && r.patient.name.toLowerCase().includes(q)) ||
      (r.patient && r.patient.synthetic_id.toLowerCase().includes(q)) ||
      (r.source_facility && r.source_facility.name.toLowerCase().includes(q)) ||
      (r.destination_facility && r.destination_facility.name.toLowerCase().includes(q))

    const matchesStatus = statusFilter === 'ALL' || r.status === statusFilter
    const matchesPriority = priorityFilter === 'ALL' || r.priority === priorityFilter

    return matchesSearch && matchesStatus && matchesPriority
  })

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Top Header / Actions */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-base font-semibold text-gray-900">Referral Loop & Receiving Facility</h2>
          <p className="text-xs text-gray-500">
            Acknowledge incoming patient transfers, track attendance, and log operational dispositions
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={loadData}
            className="flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 transition-colors"
          >
            <RefreshCw className="h-3.5 w-3.5 text-gray-500" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={onOpenCreateReferral}
            className="flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-teal-700 transition-colors"
          >
            <PlusCircle className="h-4 w-4" />
            <span>Create Referral</span>
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-xs lg:flex-row lg:items-center lg:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search patient, referral reason, or facility..."
            className="w-full rounded-lg border border-gray-300 bg-white py-2 pl-9 pr-3 text-xs text-gray-900 placeholder-gray-400 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 focus:outline-hidden"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          {/* Status Filter */}
          <div className="flex items-center gap-1.5">
            <span className="text-gray-500 text-[11px] font-medium">Status:</span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-700 focus:border-teal-500 focus:outline-hidden"
            >
              <option value="ALL">All Statuses</option>
              <option value="created">Created</option>
              <option value="awaiting_ack">Awaiting Ack</option>
              <option value="acknowledged">Acknowledged</option>
              <option value="attended">Attended</option>
              <option value="did_not_attend">No-Show</option>
              <option value="awaiting_feedback">Awaiting Feedback</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>

          {/* Priority Filter */}
          <div className="flex items-center gap-1.5">
            <span className="text-gray-500 text-[11px] font-medium">Priority:</span>
            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-700 focus:border-teal-500 focus:outline-hidden"
            >
              <option value="ALL">All Priorities</option>
              <option value="routine">Routine</option>
              <option value="urgent">Urgent</option>
              <option value="emergency">Emergency</option>
            </select>
          </div>
        </div>
      </div>

      {/* Offline Sync Queue & Local Submissions Banner (Stage 7) */}
      {localQueue.some((i) => i.status !== 'synced') && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-amber-200/80 pb-2.5">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-amber-700 shrink-0" />
              <div>
                <h4 className="text-xs font-bold text-amber-950">
                  Local Offline Submissions ({localQueue.filter((i) => i.status !== 'synced').length} Pending Sync
                  {localDrafts.length > 0 && ` • ${localDrafts.length} Local Draft(s)`})
                </h4>
                <p className="text-[11px] text-amber-800">
                  Referrals captured while offline are safely persisted in IndexedDB and waiting for server synchronization.
                </p>
              </div>
            </div>

            <button
              onClick={async () => {
                setSyncingOffline(true)
                try {
                  await processSyncQueue()
                  await loadData()
                } finally {
                  setSyncingOffline(false)
                }
              }}
              disabled={syncingOffline}
              className="flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 shadow-xs disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncingOffline ? 'animate-spin' : ''}`} />
              <span>{syncingOffline ? 'Syncing...' : 'Sync Pending Items'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {localQueue
              .filter((i) => i.status !== 'synced')
              .map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg border border-amber-200/80 bg-white p-3 space-y-1.5 text-xs shadow-xs"
                >
                  <div className="flex items-start justify-between">
                    <span className="font-semibold text-gray-900 line-clamp-1">{item.payload.reason}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                        item.status === 'failed'
                          ? 'bg-red-100 text-red-800'
                          : item.status === 'syncing'
                          ? 'bg-blue-100 text-blue-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {item.status === 'failed' ? 'Failed' : item.status === 'syncing' ? 'Syncing' : 'Local Pending'}
                    </span>
                  </div>

                  <p className="text-[11px] text-gray-600">
                    Patient: <strong>{item.patient_name}</strong> &rarr; {item.dest_facility_name}
                  </p>

                  {item.last_error && (
                    <p className="text-[10px] text-red-600 bg-red-50 p-1.5 rounded border border-red-200">
                      {item.last_error}
                    </p>
                  )}

                  <div className="flex items-center justify-between pt-1 border-t border-gray-100 text-[10px] text-gray-400">
                    <span>Captured: {new Date(item.created_at).toLocaleTimeString()}</span>
                    {item.status === 'failed' && (
                      <button
                        onClick={async () => {
                          await retryQueueItem(item.id)
                          await loadData()
                        }}
                        className="flex items-center gap-1 font-semibold text-amber-700 hover:text-amber-800"
                      >
                        <RotateCw className="h-3 w-3" />
                        Retry
                      </button>
                    )}
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Main Referral List */}
      {loading ? (
        <div className="flex min-h-[300px] flex-col items-center justify-center">
          <Loader2 className="h-7 w-7 animate-spin text-teal-600" />
          <p className="mt-2 text-xs text-gray-500">Retrieving referral logs...</p>
        </div>
      ) : error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-center text-xs text-red-800">
          <AlertCircle className="mx-auto h-6 w-6 text-red-600" />
          <p className="mt-2 font-semibold">Error loading referrals</p>
          <p className="mt-1">{error}</p>
          <button
            type="button"
            onClick={loadData}
            className="mt-3 rounded-lg bg-red-600 px-3 py-1.5 font-medium text-white hover:bg-red-700"
          >
            Retry
          </button>
        </div>
      ) : filteredReferrals.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-300 bg-white p-12 text-center">
          <FileText className="mx-auto h-8 w-8 text-gray-300" />
          <h3 className="mt-2 text-sm font-semibold text-gray-700">No Referrals Found</h3>
          <p className="mt-1 text-xs text-gray-400">
            {searchQuery || statusFilter !== 'ALL' || priorityFilter !== 'ALL'
              ? 'Try adjusting your search filters.'
              : 'Create the first patient referral to initiate the coordination loop.'}
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-gray-200 bg-gray-50/70 text-[11px] font-semibold text-gray-600 uppercase tracking-wider">
                <tr>
                  <th className="px-5 py-3">Patient</th>
                  <th className="px-5 py-3">Referral Route</th>
                  <th className="px-5 py-3">Clinical Reason</th>
                  <th className="px-5 py-3">Priority</th>
                  <th className="px-5 py-3">Status & Attendance</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredReferrals.map((r) => {
                  const statusInfo = statusBadges[r.status] || {
                    label: r.status,
                    bg: 'bg-gray-100 border-gray-200',
                    text: 'text-gray-700',
                  }
                  const priorityInfo = priorityBadges[r.priority] || {
                    label: r.priority,
                    bg: 'bg-gray-100 border-gray-200',
                    text: 'text-gray-700',
                  }

                  const canAcknowledge = r.status === 'created' || r.status === 'awaiting_ack'
                  const canRecordAttendance = r.status === 'acknowledged'

                  return (
                    <tr
                      key={r.id}
                      onClick={() => handleSelectReferral(r)}
                      className="cursor-pointer hover:bg-teal-50/40 transition-colors"
                    >
                      {/* Patient */}
                      <td className="px-5 py-3.5">
                        {r.patient ? (
                          <div>
                            <span className="font-semibold text-gray-900 block">{r.patient.name}</span>
                            <span className="text-[10px] font-mono text-teal-700">
                              {r.patient.synthetic_id} · {r.patient.village || 'Rural cluster'}
                            </span>
                          </div>
                        ) : (
                          <span className="text-gray-400 font-mono text-[11px]">
                            {r.patient_id.slice(0, 8)}...
                          </span>
                        )}
                      </td>

                      {/* Route */}
                      <td className="px-5 py-3.5 text-gray-600">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate max-w-[120px]" title={r.source_facility?.name}>
                            {r.source_facility?.name || 'Origin Facility'}
                          </span>
                          <ArrowRight className="h-3 w-3 text-gray-400 shrink-0" />
                          <span className="font-medium text-gray-900 truncate max-w-[120px]" title={r.destination_facility?.name}>
                            {r.destination_facility?.name || 'Destination Facility'}
                          </span>
                        </div>
                      </td>

                      {/* Reason */}
                      <td className="px-5 py-3.5 text-gray-700 max-w-[260px] truncate" title={r.reason}>
                        {r.reason}
                      </td>

                      {/* Priority */}
                      <td className="px-5 py-3.5">
                        <span
                          className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase border ${priorityInfo.bg} ${priorityInfo.text}`}
                        >
                          {priorityInfo.label}
                        </span>
                      </td>

                      {/* Status */}
                      <td className="px-5 py-3.5">
                        <div className="flex flex-col gap-1 items-start">
                          <span
                            className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-medium border ${statusInfo.bg} ${statusInfo.text}`}
                          >
                            {statusInfo.label}
                          </span>
                          {r.attendance_status && (
                            <span className="text-[10px] text-gray-500">
                              Att: <strong className="text-gray-700">{r.attendance_status}</strong>
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Action buttons */}
                      <td className="px-5 py-3.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {canAcknowledge && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                handleSelectReferral(r)
                              }}
                              className="rounded-md bg-purple-50 border border-purple-200 px-2 py-1 text-[10px] font-semibold text-purple-700 hover:bg-purple-100 transition-colors"
                            >
                              Acknowledge
                            </button>
                          )}
                          {canRecordAttendance && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                handleSelectReferral(r)
                              }}
                              className="rounded-md bg-teal-50 border border-teal-200 px-2 py-1 text-[10px] font-semibold text-teal-700 hover:bg-teal-100 transition-colors"
                            >
                              Attendance
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              handleSelectReferral(r)
                            }}
                            className="rounded-md border border-gray-200 bg-white px-2.5 py-1 text-[11px] font-medium text-teal-700 hover:bg-teal-50 hover:border-teal-300 transition-colors"
                          >
                            Details & Actions
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Referral Details, Receiving Actions, and Event Timeline Modal */}
      {selectedReferral && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/50 p-4 backdrop-blur-xs">
          <div className="relative flex max-h-[92vh] w-full max-w-3xl flex-col rounded-xl border border-gray-200 bg-white shadow-2xl">
            {/* Modal Header */}
            <div className="flex items-start justify-between border-b border-gray-100 px-6 py-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded-md bg-teal-50 px-2 py-0.5 font-mono text-[11px] font-bold text-teal-800">
                    REF ID: {selectedReferral.id.slice(0, 8)}...
                  </span>
                  <span
                    className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase border ${
                      priorityBadges[selectedReferral.priority]?.bg
                    } ${priorityBadges[selectedReferral.priority]?.text}`}
                  >
                    {selectedReferral.priority} Priority
                  </span>
                  <span
                    className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-medium border ${
                      statusBadges[selectedReferral.status]?.bg || 'bg-gray-100'
                    } ${statusBadges[selectedReferral.status]?.text || 'text-gray-700'}`}
                  >
                    {statusBadges[selectedReferral.status]?.label || selectedReferral.status}
                  </span>
                </div>
                <h3 className="mt-1.5 text-base font-bold text-gray-900">
                  {selectedReferral.reason}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleOpenFhirExport(selectedReferral.id)}
                  className="flex items-center gap-1.5 rounded-lg border border-purple-200 bg-purple-50 px-3 py-1.5 text-xs font-semibold text-purple-700 shadow-2xs hover:bg-purple-100 transition-colors"
                >
                  <FileCode className="h-4 w-4 text-purple-600" />
                  <span>Export FHIR R4</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedReferral(null)}
                  className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Scrollable Modal Body */}
            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5 text-xs">
              {/* Feedback Banners */}
              {actionSuccess && (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span>{actionSuccess}</span>
                </div>
              )}
              {actionError && (
                <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                  <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />
                  <span>{actionError}</span>
                </div>
              )}

              {/* Patient & Route Summary Card */}
              <div className="grid grid-cols-1 gap-3 rounded-xl bg-gray-50 p-4 sm:grid-cols-2">
                <div>
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-gray-400">
                    Patient (Synthetic)
                  </span>
                  <p className="mt-0.5 font-bold text-gray-900">
                    {selectedReferral.patient?.name || 'Patient'}
                  </p>
                  <p className="text-[11px] text-gray-500">
                    {selectedReferral.patient?.synthetic_id} · {selectedReferral.patient?.age}y · {selectedReferral.patient?.village}
                  </p>
                </div>
                <div>
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-gray-400">
                    Handoff Route
                  </span>
                  <div className="mt-0.5 flex items-center gap-1.5">
                    <span className="font-medium text-gray-800">
                      {selectedReferral.source_facility?.name || 'Origin PHC'}
                    </span>
                    <ArrowRight className="h-3 w-3 text-gray-400" />
                    <span className="font-bold text-gray-900">
                      {selectedReferral.destination_facility?.name || 'Destination DH'}
                    </span>
                  </div>
                </div>
              </div>

              {/* ============================================================= */}
              {/* STAGE 4: RECEIVING FACILITY WORKFLOW INTERFACE */}
              {/* ============================================================= */}
              <div className="rounded-xl border-2 border-teal-200 bg-white p-4 shadow-xs">
                <div className="flex items-center justify-between border-b border-gray-100 pb-2.5">
                  <div className="flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-teal-600" />
                    <h4 className="font-bold text-gray-900 text-xs">
                      Receiving Facility Operational Workspace
                    </h4>
                  </div>
                  <span className="rounded bg-teal-50 px-2 py-0.5 text-[10px] font-semibold text-teal-700">
                    Role: {demoRole.replace('_', ' ').toUpperCase()}
                  </span>
                </div>

                <div className="mt-3.5 space-y-3.5">
                  {/* Step 1: Acknowledge Referral */}
                  {(selectedReferral.status === 'created' || selectedReferral.status === 'awaiting_ack') && (
                    <div className="rounded-lg border border-purple-200 bg-purple-50/50 p-3.5">
                      <div className="flex items-center gap-2">
                        <CheckCircle className="h-4 w-4 text-purple-600" />
                        <h5 className="font-semibold text-purple-950 text-xs">
                          Step 1: Acknowledge Incoming Referral
                        </h5>
                      </div>
                      <p className="mt-1 text-[11px] text-purple-800">
                        Confirm that receiving facility has reviewed referral triage notes and accepted the transfer.
                        (Note: Acknowledgement does not imply patient has arrived).
                      </p>
                      <div className="mt-2.5 flex items-center gap-2">
                        <input
                          type="text"
                          value={ackNotes}
                          onChange={(e) => setAckNotes(e.target.value)}
                          placeholder="Optional bed/clinic availability confirmation notes..."
                          className="flex-1 rounded-md border border-purple-300 bg-white px-2.5 py-1.5 text-xs text-gray-900 placeholder-gray-400 focus:border-purple-500 focus:outline-hidden"
                        />
                        <button
                          type="button"
                          onClick={handleAcknowledge}
                          disabled={isAcking}
                          className="flex items-center gap-1 rounded-md bg-purple-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-purple-700 disabled:bg-gray-300"
                        >
                          {isAcking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle className="h-3.5 w-3.5" />}
                          <span>Acknowledge Referral</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Step 2: Record Attendance (After Acknowledgment) */}
                  {selectedReferral.status === 'acknowledged' && !selectedReferral.attendance_status && (
                    <div className="rounded-lg border border-teal-200 bg-teal-50/50 p-3.5">
                      <div className="flex items-center gap-2">
                        <UserCheck className="h-4 w-4 text-teal-700" />
                        <h5 className="font-semibold text-teal-950 text-xs">
                          Step 2: Record Patient Arrival / Attendance
                        </h5>
                      </div>
                      <p className="mt-1 text-[11px] text-teal-800">
                        Record whether the referred patient reported in person to the receiving facility desk.
                      </p>
                      <div className="mt-3 flex items-center gap-4">
                        <label className="flex items-center gap-1.5 cursor-pointer font-medium text-xs text-gray-800">
                          <input
                            type="radio"
                            name="attendance"
                            checked={attAttended === true}
                            onChange={() => setAttAttended(true)}
                            className="text-teal-600 focus:ring-teal-500"
                          />
                          <span className="flex items-center gap-1 text-emerald-800">
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                            <span>Patient Attended (Arrived at Facility)</span>
                          </span>
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer font-medium text-xs text-gray-800">
                          <input
                            type="radio"
                            name="attendance"
                            checked={attAttended === false}
                            onChange={() => setAttAttended(false)}
                            className="text-teal-600 focus:ring-teal-500"
                          />
                          <span className="flex items-center gap-1 text-rose-800">
                            <XCircle className="h-3.5 w-3.5 text-rose-600" />
                            <span>Patient Did Not Attend (No-Show)</span>
                          </span>
                        </label>
                      </div>
                      <div className="mt-2.5 flex items-center gap-2">
                        <input
                          type="text"
                          value={attNotes}
                          onChange={(e) => setAttNotes(e.target.value)}
                          placeholder="Optional arrival or verification remarks..."
                          className="flex-1 rounded-md border border-teal-300 bg-white px-2.5 py-1.5 text-xs text-gray-900 placeholder-gray-400 focus:border-teal-500 focus:outline-hidden"
                        />
                        <button
                          type="button"
                          onClick={handleAttendance}
                          disabled={isRecordingAtt}
                          className="flex items-center gap-1 rounded-md bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-teal-700 disabled:bg-gray-300"
                        >
                          {isRecordingAtt ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                          <span>Confirm Attendance</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Step 3: Record Operational Disposition */}
                  {selectedReferral.status !== 'completed' &&
                    selectedReferral.status !== 'cancelled' &&
                    selectedReferral.status !== 'created' &&
                    selectedReferral.status !== 'awaiting_ack' &&
                    !selectedReferral.disposition && (
                      <div className="rounded-lg border border-indigo-200 bg-indigo-50/40 p-3.5">
                        <div className="flex items-center gap-2">
                          <CornerDownRight className="h-4 w-4 text-indigo-700" />
                          <h5 className="font-semibold text-indigo-950 text-xs">
                            Step 3: Record Operational Disposition
                          </h5>
                        </div>
                        <p className="mt-1 text-[11px] text-indigo-800">
                          Select the operational outcome of this referral. No AI diagnosis or automated conclusions.
                        </p>

                        {/* Operational Outcome Radios */}
                        <div className="mt-2.5 space-y-1.5">
                          {/* Assessed (only if attended) */}
                          <label
                            className={`flex items-start gap-2 rounded-md border p-2 cursor-pointer transition-colors ${
                              dispType === 'assessed'
                                ? 'border-teal-500 bg-white'
                                : 'border-gray-200 bg-gray-50/50'
                            }`}
                          >
                            <input
                              type="radio"
                              name="dispType"
                              value="assessed"
                              disabled={selectedReferral.attendance_status !== 'attended'}
                              checked={dispType === 'assessed'}
                              onChange={() => setDispType('assessed')}
                              className="mt-0.5 text-teal-600"
                            />
                            <div>
                              <span className="font-semibold text-gray-900 block text-xs">
                                Patient assessed at receiving facility
                              </span>
                              <span className="text-[11px] text-gray-500">
                                Clinical assessment performed; advances to specialist review & feedback loop.
                                {selectedReferral.attendance_status !== 'attended' && (
                                  <span className="block text-rose-600 font-medium">
                                    (Requires attendance to be marked first)
                                  </span>
                                )}
                              </span>
                            </div>
                          </label>

                          {/* Redirected */}
                          <label
                            className={`flex items-start gap-2 rounded-md border p-2 cursor-pointer transition-colors ${
                              dispType === 'redirected'
                                ? 'border-sky-500 bg-white'
                                : 'border-gray-200 bg-gray-50/50'
                            }`}
                          >
                            <input
                              type="radio"
                              name="dispType"
                              value="redirected"
                              checked={dispType === 'redirected'}
                              onChange={() => setDispType('redirected')}
                              className="mt-0.5 text-sky-600"
                            />
                            <div className="flex-1">
                              <span className="font-semibold text-gray-900 block text-xs">
                                Patient redirected to another facility
                              </span>
                              <span className="text-[11px] text-gray-500">
                                Requires tertiary or alternate specialist unit.
                              </span>
                              {dispType === 'redirected' && (
                                <div className="mt-2">
                                  <label className="block text-[10px] font-semibold text-gray-600">
                                    Target Redirection Facility:
                                  </label>
                                  <select
                                    value={dispRedirectId}
                                    onChange={(e) => setDispRedirectId(e.target.value)}
                                    className="mt-1 block w-full rounded-md border border-gray-300 bg-white p-1 text-xs"
                                  >
                                    {facilities
                                      .filter((f) => f.id !== selectedReferral.destination_facility_id)
                                      .map((f) => (
                                        <option key={f.id} value={f.id}>
                                          {f.name} ({f.facility_type})
                                        </option>
                                      ))}
                                  </select>
                                </div>
                              )}
                            </div>
                          </label>

                          {/* Did not attend */}
                          <label
                            className={`flex items-start gap-2 rounded-md border p-2 cursor-pointer transition-colors ${
                              dispType === 'did_not_attend'
                                ? 'border-rose-500 bg-white'
                                : 'border-gray-200 bg-gray-50/50'
                            }`}
                          >
                            <input
                              type="radio"
                              name="dispType"
                              value="did_not_attend"
                              checked={dispType === 'did_not_attend'}
                              onChange={() => setDispType('did_not_attend')}
                              className="mt-0.5 text-rose-600"
                            />
                            <div>
                              <span className="font-semibold text-gray-900 block text-xs">
                                Patient did not attend receiving facility
                              </span>
                              <span className="text-[11px] text-gray-500">
                                Referral closed as No-Show after follow-up period.
                              </span>
                            </div>
                          </label>

                          {/* Unable to process */}
                          <label
                            className={`flex items-start gap-2 rounded-md border p-2 cursor-pointer transition-colors ${
                              dispType === 'unable_to_process'
                                ? 'border-amber-500 bg-white'
                                : 'border-gray-200 bg-gray-50/50'
                            }`}
                          >
                            <input
                              type="radio"
                              name="dispType"
                              value="unable_to_process"
                              checked={dispType === 'unable_to_process'}
                              onChange={() => setDispType('unable_to_process')}
                              className="mt-0.5 text-amber-600"
                            />
                            <div>
                              <span className="font-semibold text-gray-900 block text-xs">
                                Referral unable to be processed
                              </span>
                              <span className="text-[11px] text-gray-500">
                                Facility unable to process (e.g. diagnostics offline, bed capacity).
                              </span>
                            </div>
                          </label>
                        </div>

                        {/* Notes input & Submit */}
                        <div className="mt-3">
                          <label className="block text-[11px] font-semibold text-gray-700">
                            Operational Notes / Clinical Reason <span className="text-red-500">*</span>
                          </label>
                          <textarea
                            rows={2}
                            value={dispNotes}
                            onChange={(e) => setDispNotes(e.target.value)}
                            placeholder="Provide required notes describing the operational disposition rationale..."
                            className="mt-1 block w-full rounded-md border border-gray-300 p-2 text-xs placeholder-gray-400 focus:border-indigo-500 focus:outline-hidden"
                            required
                          />
                        </div>

                        <div className="mt-3 flex justify-end">
                          <button
                            type="button"
                            onClick={handleDisposition}
                            disabled={isRecordingDisp || !dispNotes.trim()}
                            className="flex items-center gap-1.5 rounded-md bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:bg-gray-300 transition-colors"
                          >
                            {isRecordingDisp ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                            <span>Record Operational Disposition</span>
                          </button>
                        </div>
                      </div>
                    )}

                  {/* Summary of Recorded Operational Disposition */}
                  {selectedReferral.disposition && (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3.5">
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 font-bold text-emerald-950 text-xs">
                          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                          <span>Operational Disposition Recorded</span>
                        </span>
                        <span className="rounded bg-emerald-100 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-800 uppercase">
                          {selectedReferral.disposition.replace('_', ' ')}
                        </span>
                      </div>
                      {selectedReferral.disposition_notes && (
                        <p className="mt-2 text-xs text-gray-700 bg-white rounded border border-emerald-100 p-2.5">
                          {selectedReferral.disposition_notes}
                        </p>
                      )}
                      {selectedReferral.attendance_status && (
                        <p className="mt-1 text-[11px] text-gray-500">
                          Attendance: <strong className="text-gray-800">{selectedReferral.attendance_status}</strong>
                          {selectedReferral.attended_at && ` (at ${new Date(selectedReferral.attended_at).toLocaleTimeString()})`}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Linked Diagnostic Orders (Stage 6) */}
              {selectedReferral.diagnostic_requests && selectedReferral.diagnostic_requests.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between border-b border-gray-100 pb-1.5">
                    <h4 className="flex items-center gap-1.5 font-bold text-gray-900 text-xs">
                      <Activity className="h-4 w-4 text-teal-600" />
                      <span>Coordinated Diagnostic Investigations ({selectedReferral.diagnostic_requests.length})</span>
                    </h4>
                  </div>
                  <div className="space-y-2">
                    {selectedReferral.diagnostic_requests.map((diag) => (
                      <div
                        key={diag.id}
                        className="rounded-lg border border-gray-200 bg-gray-50/70 p-3 space-y-1.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-gray-900 text-xs">
                            {diag.service_name} ({diag.service_code})
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                              diag.status === 'completed'
                                ? 'bg-emerald-100 text-emerald-800'
                                : diag.status === 'scheduled'
                                ? 'bg-blue-100 text-blue-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {diag.status}
                          </span>
                        </div>
                        <p className="text-[11px] text-gray-600">
                          <span className="font-medium">Indication:</span> {diag.clinical_indication}
                        </p>
                        {diag.scheduled_date && (
                          <p className="text-[11px] text-blue-700">
                            <strong>Slot:</strong> {diag.scheduled_date}
                          </p>
                        )}
                        {diag.status === 'completed' && diag.result_summary && (
                          <div className="rounded bg-white p-2 border border-emerald-200 text-[11px] text-emerald-950">
                            <strong>Findings:</strong> {diag.result_summary}
                            {diag.document_reference_id && (
                              <span className="block mt-0.5 font-mono text-[10px] text-gray-500">
                                Ref: {diag.document_reference_id}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Stage 8: Follow-up & Care Coordination Tasks */}
              <div className="space-y-2">
                <div className="flex items-center justify-between border-b border-gray-100 pb-1.5">
                  <h4 className="flex items-center gap-1.5 font-bold text-gray-900 text-xs">
                    <ClipboardList className="h-4 w-4 text-teal-600" />
                    <span>Follow-Up Tasks ({selectedReferral.tasks?.length || 0})</span>
                  </h4>
                  <button
                    type="button"
                    onClick={() => {
                      setIsAddingTask(!isAddingTask)
                      setTaskError(null)
                    }}
                    className="flex items-center gap-1 text-[11px] font-semibold text-teal-700 hover:text-teal-800"
                  >
                    <PlusCircle className="h-3.5 w-3.5" />
                    {isAddingTask ? 'Cancel' : 'Add Follow-Up Task'}
                  </button>
                </div>

                {/* Inline task creation form */}
                {isAddingTask && (
                  <form
                    onSubmit={handleCreateReferralTask}
                    className="rounded-lg border border-teal-200 bg-teal-50/40 p-3 text-xs space-y-2.5"
                  >
                    <div className="font-semibold text-teal-900 text-[11px]">New Follow-Up Action</div>
                    {taskError && (
                      <div className="rounded bg-red-50 p-2 text-red-700 text-[11px] border border-red-200">
                        {taskError}
                      </div>
                    )}
                    <div>
                      <input
                        type="text"
                        placeholder="Task title (e.g. Schedule transport or clarify history)..."
                        value={taskTitle}
                        onChange={(e) => setTaskTitle(e.target.value)}
                        required
                        minLength={3}
                        className="w-full rounded border border-gray-300 py-1.5 px-2.5 text-xs bg-white"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={taskType}
                        onChange={(e) => setTaskType(e.target.value as TaskType)}
                        className="rounded border border-gray-300 py-1 px-2 text-xs bg-white"
                      >
                        <option value="patient_followup">Patient Follow-up</option>
                        <option value="diagnostic_coordination">Diagnostic Coordination</option>
                        <option value="clarification">Specialist Clarification</option>
                        <option value="referral_coordination">Referral Coordination</option>
                        <option value="other">Other</option>
                      </select>
                      <select
                        value={taskPriority}
                        onChange={(e) => setTaskPriority(e.target.value as TaskPriority)}
                        className="rounded border border-gray-300 py-1 px-2 text-xs bg-white"
                      >
                        <option value="routine">Routine</option>
                        <option value="urgent">Urgent</option>
                        <option value="emergency">Emergency</option>
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={taskRole}
                        onChange={(e) => {
                          const r = e.target.value as TaskRole
                          setTaskRole(r)
                          if (r === 'asha_worker') setTaskActorName('Sunita Devi (ASHA)')
                          else if (r === 'anm_nurse') setTaskActorName('Sister Teresa (ANM)')
                          else if (r === 'chc_coordinator') setTaskActorName('R. Sharma (Coordinator)')
                          else if (r === 'medical_officer') setTaskActorName('Dr. K. Verma (MO)')
                          else setTaskActorName('Lab Tech P. Das')
                        }}
                        className="rounded border border-gray-300 py-1 px-2 text-xs bg-white"
                      >
                        <option value="asha_worker">ASHA Worker</option>
                        <option value="anm_nurse">ANM Nurse</option>
                        <option value="chc_coordinator">CHC Coordinator</option>
                        <option value="medical_officer">Medical Officer</option>
                        <option value="diagnostic_desk">Diagnostic Desk</option>
                      </select>
                      <input
                        type="date"
                        value={taskDueDate}
                        onChange={(e) => setTaskDueDate(e.target.value)}
                        className="rounded border border-gray-300 py-1 px-2 text-xs bg-white"
                      />
                    </div>
                    <div>
                      <textarea
                        rows={2}
                        placeholder="Optional task instructions..."
                        value={taskDesc}
                        onChange={(e) => setTaskDesc(e.target.value)}
                        className="w-full rounded border border-gray-300 py-1 px-2.5 text-xs bg-white"
                      />
                    </div>
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setIsAddingTask(false)}
                        className="rounded border border-gray-300 bg-white px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={taskSubmitting}
                        className="rounded bg-teal-600 px-3 py-1 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
                      >
                        {taskSubmitting ? 'Creating...' : 'Create Task'}
                      </button>
                    </div>
                  </form>
                )}

                {/* List of existing tasks */}
                {selectedReferral.tasks && selectedReferral.tasks.length > 0 ? (
                  <div className="space-y-2">
                    {selectedReferral.tasks.map((t) => (
                      <div
                        key={t.id}
                        className="rounded-lg border border-gray-200 bg-gray-50/70 p-2.5 space-y-1 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-gray-900">{t.title}</span>
                          <span className={`rounded border px-1.5 py-0.2 text-[10px] font-semibold ${
                            t.status === 'completed'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : t.status === 'in_progress'
                              ? 'bg-blue-50 text-blue-800 border-blue-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}>
                            {t.status.replace('_', ' ')}
                          </span>
                        </div>
                        {t.description && <p className="text-gray-600 text-[11px]">{t.description}</p>}
                        <div className="flex items-center justify-between text-[10px] text-gray-500 pt-1 border-t border-gray-100">
                          <span>Assignee: {t.assigned_actor_name || t.assigned_actor_role}</span>
                          {t.due_date && <span>Due: {t.due_date.slice(0, 10)}</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-gray-400 py-1">No follow-up tasks currently assigned for this referral.</p>
                )}
              </div>

              {/* Event Timeline (Append-Only Audit Trail) */}
              <div>
                <div className="flex items-center justify-between border-b border-gray-100 pb-2">
                  <h4 className="flex items-center gap-1.5 font-bold text-gray-900 text-xs">
                    <History className="h-4 w-4 text-teal-600" />
                    <span>Referral Event Timeline (Append-Only Audit Log)</span>
                  </h4>
                  <span className="text-[11px] text-gray-400 font-mono">
                    {timelineEvents.length} Recorded Event(s)
                  </span>
                </div>

                {loadingTimeline ? (
                  <div className="flex py-8 items-center justify-center">
                    <Loader2 className="h-5 w-5 animate-spin text-teal-600" />
                    <span className="ml-2 text-xs text-gray-500">Loading audit trail...</span>
                  </div>
                ) : timelineError ? (
                  <div className="mt-2 rounded-lg bg-red-50 p-3 text-red-700">
                    {timelineError}
                  </div>
                ) : timelineEvents.length === 0 ? (
                  <p className="mt-2 text-gray-400">No events found for this referral.</p>
                ) : (
                  <div className="mt-3 relative pl-6 border-l-2 border-teal-200 space-y-3.5">
                    {timelineEvents.map((evt) => (
                      <div key={evt.id} className="relative">
                        {/* Dot indicator */}
                        <div className="absolute -left-[31px] top-1 h-3.5 w-3.5 rounded-full border-2 border-teal-600 bg-white" />

                        <div className="rounded-lg border border-gray-200 bg-white p-3 shadow-2xs">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-gray-900 text-xs">
                              {evt.event_type}
                            </span>
                            <span className="rounded bg-gray-100 px-1.5 py-0.5 font-mono text-[10px] text-gray-600">
                              Seq #{evt.server_sequence ?? '—'}
                            </span>
                          </div>
                          {evt.description && (
                            <p className="mt-1 text-xs text-gray-600 leading-relaxed">
                              {evt.description}
                            </p>
                          )}
                          <div className="mt-2 flex items-center justify-between text-[10px] text-gray-400 border-t border-gray-50 pt-1.5">
                            <span className="font-mono">UUID: {evt.event_id.slice(0, 8)}...</span>
                            <span>
                              {evt.server_timestamp
                                ? new Date(evt.server_timestamp).toLocaleString()
                                : 'Timestamp logged'}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-between border-t border-gray-100 px-6 py-3">
              <button
                type="button"
                onClick={() => handleOpenFhirExport(selectedReferral.id)}
                className="flex items-center gap-1.5 rounded-lg border border-purple-200 bg-purple-50 px-3 py-1.5 text-xs font-semibold text-purple-700 hover:bg-purple-100"
              >
                <FileCode className="h-4 w-4 text-purple-600" />
                <span>Export FHIR R4 Bundle</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedReferral(null)}
                className="rounded-lg border border-gray-300 bg-white px-4 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------- */}
      {/* FHIR R4 Export Modal (Stage 9 Interoperability) */}
      {/* ------------------------------------------------------------------- */}
      {fhirModalOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-gray-900/60 p-4 backdrop-blur-xs">
          <div className="relative flex max-h-[92vh] w-full max-w-4xl flex-col rounded-xl border border-gray-200 bg-white shadow-2xl">
            {/* Modal Header */}
            <div className="flex items-start justify-between border-b border-gray-100 px-6 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-purple-100 text-purple-700">
                  <FileCode className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-gray-900">FHIR R4 Bundle Export</h3>
                    <span className="rounded bg-purple-100 px-2 py-0.5 text-[10px] font-bold text-purple-800">
                      HL7 FHIR R4
                    </span>
                    <span className="rounded bg-teal-100 px-2 py-0.5 text-[10px] font-bold text-teal-800">
                      Collection
                    </span>
                    <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                      Synthetic Non-PHI
                    </span>
                  </div>
                  <p className="text-xs text-gray-500">
                    Structurally valid HL7 FHIR R4 Bundle representing the referral journey for interoperability.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setFhirModalOpen(false)}
                className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4 text-xs">
              {fhirLoading ? (
                <div className="flex h-64 flex-col items-center justify-center">
                  <Loader2 className="h-8 w-8 animate-spin text-purple-600" />
                  <p className="mt-2 text-xs text-gray-500">Generating FHIR R4 bundle...</p>
                </div>
              ) : fhirError ? (
                <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">
                  <div className="flex items-center gap-2 font-semibold">
                    <AlertCircle className="h-4 w-4 text-red-600" />
                    FHIR Export Error
                  </div>
                  <p className="mt-1 text-xs">{fhirError}</p>
                </div>
              ) : fhirBundle ? (
                <>
                  {/* Summary Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-purple-200 bg-purple-50/60 p-3">
                    <div className="flex items-center gap-4">
                      <div>
                        <span className="text-[10px] font-medium text-purple-600 uppercase">Bundle Type</span>
                        <div className="font-bold text-purple-950 font-mono">{fhirBundle.type || 'collection'}</div>
                      </div>
                      <div className="border-l border-purple-200 pl-4">
                        <span className="text-[10px] font-medium text-purple-600 uppercase">Total Resources</span>
                        <div className="font-bold text-purple-950 font-mono">{fhirBundle.total || 0} Entries</div>
                      </div>
                      <div className="border-l border-purple-200 pl-4">
                        <span className="text-[10px] font-medium text-purple-600 uppercase">Identifier</span>
                        <div className="font-bold text-purple-950 font-mono">{fhirBundle.identifier?.value || fhirBundle.id}</div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleCopyFhir}
                        className="flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 shadow-2xs hover:bg-gray-50 transition-colors"
                      >
                        {fhirCopied ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                            <span className="text-emerald-700">Copied!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5 text-gray-500" />
                            <span>Copy JSON</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadFhir}
                        className="flex items-center gap-1.5 rounded-lg bg-purple-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-purple-700 transition-colors"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Download .json</span>
                      </button>
                    </div>
                  </div>

                  {/* Included Resource Badges */}
                  {Array.isArray(fhirBundle.entry) && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-gray-500 mr-1">Resource Manifest:</span>
                      {Array.from(new Set(fhirBundle.entry.map((e: any) => e.resource?.resourceType))).map((type: any) => (
                        <span
                          key={type}
                          className="rounded border border-gray-200 bg-gray-50 px-2 py-0.5 text-[10px] font-mono font-medium text-gray-700"
                        >
                          {type}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Formatted Code Block */}
                  <div className="relative rounded-lg border border-gray-800 bg-gray-950 p-4 text-[11px] font-mono text-gray-200 overflow-x-auto max-h-[50vh]">
                    <pre className="whitespace-pre">
                      {JSON.stringify(fhirBundle, null, 2)}
                    </pre>
                  </div>
                </>
              ) : null}
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-between border-t border-gray-100 px-6 py-3">
              <span className="text-[11px] text-gray-400">
                CareBridge Interoperability Foundation • Synthetic FHIR R4 Bundle
              </span>
              <button
                type="button"
                onClick={() => setFhirModalOpen(false)}
                className="rounded-lg border border-gray-300 bg-white px-4 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
