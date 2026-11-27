import { useState, useEffect } from 'react'
import {
  ClipboardList,
  Search,
  AlertCircle,
  CheckCircle2,
  AlertTriangle,
  Plus,
  RefreshCw,
  X,
  User,
  ArrowRight,
  Calendar,
  Check,
  Ban,
  Loader2,
} from 'lucide-react'
import {
  getTasks,
  getTaskStats,
  createTask,
  updateTask,
  completeTask,
  cancelTask,
  getReferrals,
  generateEventId,
  ApiError,
} from '../api/client'
import type {
  FollowUpTask,
  TaskStats,
  TaskStatus,
  TaskPriority,
  TaskType,
  TaskRole,
  Referral,
  FollowUpTaskCreatePayload,
} from '../api/types'

// Role display configurations
export const roleLabels: Record<TaskRole, { label: string; icon: string; defaultName: string }> = {
  asha_worker: { label: 'Frontline ASHA Worker', icon: '👩‍⚕️', defaultName: 'Sunita Devi (ASHA)' },
  anm_nurse: { label: 'Sub-Centre ANM Nurse', icon: '🩺', defaultName: 'Sister Teresa (ANM)' },
  chc_coordinator: { label: 'CHC Referral Coordinator', icon: '📋', defaultName: 'R. Sharma (Coordinator)' },
  medical_officer: { label: 'Primary Health Officer', icon: '👨‍⚕️', defaultName: 'Dr. K. Verma (MO)' },
  diagnostic_desk: { label: 'Diagnostic Desk / Lab Tech', icon: '🔬', defaultName: 'Lab Tech P. Das' },
}

export const taskTypeLabels: Record<TaskType, { label: string; desc: string; badge: string }> = {
  patient_followup: {
    label: 'Patient Follow-Up',
    desc: 'Home visit, vital signs check, or medication compliance review',
    badge: 'bg-teal-50 text-teal-800 border-teal-200',
  },
  diagnostic_coordination: {
    label: 'Diagnostic Coordination',
    desc: 'Sample delivery, appointment booking, or transport assistance',
    badge: 'bg-purple-50 text-purple-800 border-purple-200',
  },
  clarification: {
    label: 'Specialist Clarification',
    desc: 'Gathering clinical context or missing history requested by specialist',
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  referral_coordination: {
    label: 'Referral Coordination',
    desc: 'Inter-facility logistics, ambulance booking, or arrival confirmation',
    badge: 'bg-blue-50 text-blue-800 border-blue-200',
  },
  other: {
    label: 'Operational Task',
    desc: 'General administrative or non-clinical coordination item',
    badge: 'bg-gray-50 text-gray-800 border-gray-200',
  },
}

export const priorityConfig: Record<TaskPriority, { label: string; badge: string; dot: string }> = {
  emergency: {
    label: 'Emergency',
    badge: 'bg-red-100 text-red-800 border-red-200 font-semibold',
    dot: 'bg-red-500',
  },
  urgent: {
    label: 'Urgent',
    badge: 'bg-amber-100 text-amber-800 border-amber-200 font-semibold',
    dot: 'bg-amber-500',
  },
  routine: {
    label: 'Routine',
    badge: 'bg-blue-50 text-blue-700 border-blue-200',
    dot: 'bg-blue-400',
  },
}

export const statusConfig: Record<TaskStatus, { label: string; badge: string; bg: string }> = {
  open: { label: 'Open', badge: 'bg-amber-50 text-amber-800 border-amber-200', bg: 'border-l-amber-500' },
  in_progress: { label: 'In Progress', badge: 'bg-blue-50 text-blue-800 border-blue-200', bg: 'border-l-blue-500' },
  completed: { label: 'Completed', badge: 'bg-emerald-50 text-emerald-800 border-emerald-200', bg: 'border-l-emerald-500' },
  cancelled: { label: 'Cancelled', badge: 'bg-gray-100 text-gray-700 border-gray-200', bg: 'border-l-gray-400' },
}

interface FollowUpTasksWorkspaceProps {
  initialReferralId?: string
  onNavigateToReferral?: (referralId: string) => void
}

export default function FollowUpTasksWorkspace({
  initialReferralId,
  onNavigateToReferral,
}: FollowUpTasksWorkspaceProps) {
  const [tasks, setTasks] = useState<FollowUpTask[]>([])
  const [stats, setStats] = useState<TaskStats | null>(null)
  const [referrals, setReferrals] = useState<Referral[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Filters
  const [statusTab, setStatusTab] = useState<'all' | TaskStatus>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [priorityFilter, setPriorityFilter] = useState<'all' | TaskPriority>('all')
  const [roleFilter, setRoleFilter] = useState<'all' | TaskRole>('all')
  const [typeFilter, setTypeFilter] = useState<'all' | TaskType>('all')
  const [referralFilter, setReferralFilter] = useState<string>(initialReferralId || 'all')

  // Modals
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [selectedTask, setSelectedTask] = useState<FollowUpTask | null>(null)
  const [completingTask, setCompletingTask] = useState<FollowUpTask | null>(null)
  const [completionNotes, setCompletionNotes] = useState('')
  const [completionActor, setCompletionActor] = useState('')
  const [cancellingTask, setCancellingTask] = useState<FollowUpTask | null>(null)
  const [cancellationNotes, setCancellationNotes] = useState('')
  const [actionLoading, setActionLoading] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  // Form State for new task
  const [newTitle, setNewTitle] = useState('')
  const [newDescription, setNewDescription] = useState('')
  const [newReferralId, setNewReferralId] = useState(initialReferralId || '')
  const [newTaskType, setNewTaskType] = useState<TaskType>('patient_followup')
  const [newPriority, setNewPriority] = useState<TaskPriority>('routine')
  const [newRole, setNewRole] = useState<TaskRole>('asha_worker')
  const [newActorName, setNewActorName] = useState('Sunita Devi (ASHA)')
  const [newDueDate, setNewDueDate] = useState('')
  const [createError, setCreateError] = useState<string | null>(null)
  const [createSubmitting, setCreateSubmitting] = useState(false)

  // Fetch data
  const fetchData = async () => {
    setLoading(true)
    setError(null)
    try {
      const [fetchedTasks, fetchedStats, fetchedReferrals] = await Promise.all([
        getTasks(),
        getTaskStats(),
        getReferrals(),
      ])
      setTasks(fetchedTasks)
      setStats(fetchedStats)
      setReferrals(fetchedReferrals)
      if (!newReferralId && fetchedReferrals.length > 0) {
        setNewReferralId(fetchedReferrals[0].id)
      }
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setError(`Failed to load tasks: ${err.message}`)
      } else {
        setError('Connection error: could not connect to task service.')
      }
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchData()
  }, [])

  // Auto-populate actor name when role changes in modal
  const handleRoleChange = (role: TaskRole) => {
    setNewRole(role)
    setNewActorName(roleLabels[role].defaultName)
  }

  // Filter tasks
  const todayStr = new Date().toISOString().slice(0, 10)
  const filteredTasks = tasks.filter((task) => {
    if (statusTab !== 'all' && task.status !== statusTab) return false
    if (priorityFilter !== 'all' && task.priority !== priorityFilter) return false
    if (roleFilter !== 'all' && task.assigned_actor_role !== roleFilter) return false
    if (typeFilter !== 'all' && task.task_type !== typeFilter) return false
    if (referralFilter !== 'all' && task.referral_id !== referralFilter) return false

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim()
      const matchesTitle = task.title.toLowerCase().includes(q)
      const matchesDesc = (task.description || '').toLowerCase().includes(q)
      const matchesActor = (task.assigned_actor_name || '').toLowerCase().includes(q)
      const matchesPatient = (task.patient?.name || '').toLowerCase().includes(q) || (task.patient?.synthetic_id || '').toLowerCase().includes(q)
      if (!matchesTitle && !matchesDesc && !matchesActor && !matchesPatient) return false
    }

    return true
  })

  // Quick action: Start task
  const handleStartTask = async (task: FollowUpTask) => {
    setActionLoading(true)
    setActionError(null)
    try {
      const updated = await updateTask(task.id, {
        status: 'in_progress',
        event_id: generateEventId(),
      })
      setTasks((prev) => prev.map((t) => (t.id === task.id ? updated : t)))
      if (selectedTask?.id === task.id) setSelectedTask(updated)
      const updatedStats = await getTaskStats()
      setStats(updatedStats)
    } catch (err: unknown) {
      setActionError(err instanceof ApiError ? err.message : 'Failed to update task')
    } finally {
      setActionLoading(false)
    }
  }

  // Submit Complete
  const handleConfirmComplete = async () => {
    if (!completingTask) return
    setActionLoading(true)
    setActionError(null)
    try {
      const updated = await completeTask(
        completingTask.id,
        completionNotes.trim() || undefined,
        completionActor.trim() || completingTask.assigned_actor_name || 'Frontline Healthcare Worker',
        generateEventId()
      )
      setTasks((prev) => prev.map((t) => (t.id === completingTask.id ? updated : t)))
      if (selectedTask?.id === completingTask.id) setSelectedTask(updated)
      setCompletingTask(null)
      setCompletionNotes('')
      const updatedStats = await getTaskStats()
      setStats(updatedStats)
    } catch (err: unknown) {
      setActionError(err instanceof ApiError ? err.message : 'Failed to complete task')
    } finally {
      setActionLoading(false)
    }
  }

  // Submit Cancel
  const handleConfirmCancel = async () => {
    if (!cancellingTask) return
    setActionLoading(true)
    setActionError(null)
    try {
      const updated = await cancelTask(
        cancellingTask.id,
        cancellationNotes.trim() || undefined,
        cancellingTask.assigned_actor_name || 'Frontline Healthcare Worker',
        generateEventId()
      )
      setTasks((prev) => prev.map((t) => (t.id === cancellingTask.id ? updated : t)))
      if (selectedTask?.id === cancellingTask.id) setSelectedTask(updated)
      setCancellingTask(null)
      setCancellationNotes('')
      const updatedStats = await getTaskStats()
      setStats(updatedStats)
    } catch (err: unknown) {
      setActionError(err instanceof ApiError ? err.message : 'Failed to cancel task')
    } finally {
      setActionLoading(false)
    }
  }

  // Submit Create Task
  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newTitle.trim()) {
      setCreateError('Please enter a task title.')
      return
    }
    if (!newReferralId) {
      setCreateError('Please select a linked clinical referral.')
      return
    }

    setCreateSubmitting(true)
    setCreateError(null)

    const payload: FollowUpTaskCreatePayload = {
      referral_id: newReferralId,
      title: newTitle.trim(),
      description: newDescription.trim() || undefined,
      task_type: newTaskType,
      priority: newPriority,
      assigned_actor_role: newRole,
      assigned_actor_name: newActorName.trim() || undefined,
      due_date: newDueDate || undefined,
      event_id: generateEventId(),
    }

    try {
      const created = await createTask(payload)
      setTasks((prev) => [created, ...prev])
      const updatedStats = await getTaskStats()
      setStats(updatedStats)
      setIsCreateModalOpen(false)
      // Reset form
      setNewTitle('')
      setNewDescription('')
      setNewDueDate('')
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setCreateError(err.message)
      } else {
        setCreateError('Failed to create task. Check connection.')
      }
    } finally {
      setCreateSubmitting(false)
    }
  }

  // Open complete dialog
  const openCompleteDialog = (task: FollowUpTask) => {
    setCompletingTask(task)
    setCompletionNotes('')
    setCompletionActor(task.assigned_actor_name || roleLabels[task.assigned_actor_role].defaultName)
  }

  // Open cancel dialog
  const openCancelDialog = (task: FollowUpTask) => {
    setCancellingTask(task)
    setCancellationNotes('')
  }

  return (
    <div className="space-y-6">
      {/* Top Banner & Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-teal-100 text-teal-700">
              <ClipboardList className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold text-gray-900">Follow-Up & Care Coordination Tasks</h1>
                <span className="rounded bg-teal-100 px-2 py-0.5 text-xs font-semibold text-teal-800">
                  Stage 8
                </span>
                <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                  Synthetic Only
                </span>
              </div>
              <p className="text-xs text-gray-500">
                Track operational actions, ASHA home visits, diagnostic sample handling, and specialist clarifications.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={fetchData}
            disabled={loading}
            className="flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-700 shadow-xs hover:bg-gray-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => {
              setIsCreateModalOpen(true)
              setCreateError(null)
            }}
            className="flex items-center gap-1.5 rounded-lg bg-teal-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-teal-700"
          >
            <Plus className="h-4 w-4" />
            New Coordination Task
          </button>
        </div>
      </div>

      {/* Safety Boundary Notice */}
      <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3 text-xs text-blue-800">
        <div className="flex items-start gap-2">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
          <div>
            <span className="font-semibold">Operational Tracking Boundary:</span> CareBridge follow-up tasks are operational tracking records for frontline coordination, transport scheduling, and diagnostic handoffs. They are strictly non-prescriptive and do not perform AI diagnosis or autonomous clinical decisions.
          </div>
        </div>
      </div>

      {/* Error banner */}
      {(error || actionError) && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-5 w-5 text-red-600 shrink-0" />
            <span>{error || actionError}</span>
          </div>
        </div>
      )}

      {/* Metrics Row */}
      {stats && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-lg border border-gray-200 bg-white p-3.5 shadow-2xs">
            <div className="text-[11px] font-medium text-gray-500 uppercase tracking-wider">Total Tasks</div>
            <div className="mt-1 text-2xl font-bold text-gray-900">{stats.total}</div>
            <div className="mt-0.5 text-[10px] text-gray-400">All registered tasks</div>
          </div>

          <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3.5 shadow-2xs">
            <div className="text-[11px] font-medium text-amber-700 uppercase tracking-wider">Open</div>
            <div className="mt-1 text-2xl font-bold text-amber-800">{stats.open}</div>
            <div className="mt-0.5 text-[10px] text-amber-600">Pending initiation</div>
          </div>

          <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-3.5 shadow-2xs">
            <div className="text-[11px] font-medium text-blue-700 uppercase tracking-wider">In Progress</div>
            <div className="mt-1 text-2xl font-bold text-blue-800">{stats.in_progress}</div>
            <div className="mt-0.5 text-[10px] text-blue-600">Active coordination</div>
          </div>

          <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3.5 shadow-2xs">
            <div className="text-[11px] font-medium text-emerald-700 uppercase tracking-wider">Completed</div>
            <div className="mt-1 text-2xl font-bold text-emerald-800">{stats.completed}</div>
            <div className="mt-0.5 text-[10px] text-emerald-600">Resolved actions</div>
          </div>

          <div className="rounded-lg border border-red-200 bg-red-50/60 p-3.5 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-red-700 uppercase tracking-wider">Overdue</span>
              {stats.overdue > 0 && <span className="h-2 w-2 rounded-full bg-red-500 animate-ping" />}
            </div>
            <div className="mt-1 text-2xl font-bold text-red-800">{stats.overdue}</div>
            <div className="mt-0.5 text-[10px] text-red-600">Past target date</div>
          </div>

          <div className="rounded-lg border border-purple-200 bg-purple-50/50 p-3.5 shadow-2xs">
            <div className="text-[11px] font-medium text-purple-700 uppercase tracking-wider">Urgent / Emer.</div>
            <div className="mt-1 text-2xl font-bold text-purple-800">{stats.urgent_or_emergency}</div>
            <div className="mt-0.5 text-[10px] text-purple-600">High priority pending</div>
          </div>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-xs space-y-3">
        {/* Status Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-gray-100 pb-3">
          <span className="mr-2 text-xs font-semibold text-gray-400 uppercase tracking-wider">Status:</span>
          {(['all', 'open', 'in_progress', 'completed', 'cancelled'] as const).map((tab) => {
            const isActive = statusTab === tab
            const count =
              tab === 'all'
                ? tasks.length
                : tasks.filter((t) => t.status === tab).length

            return (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusTab(tab)}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  isActive
                    ? 'bg-teal-600 text-white shadow-xs font-semibold'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                <span>{tab === 'all' ? 'All Tasks' : statusConfig[tab].label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[10px] ${
                    isActive ? 'bg-teal-700 text-teal-100' : 'bg-gray-200 text-gray-700'
                  }`}
                >
                  {count}
                </span>
              </button>
            )
          })}
        </div>

        {/* Search & Dropdown Filters */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          {/* Search Input */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
            <input
              type="text"
              placeholder="Search title, patient, actor..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-lg border border-gray-300 py-1.5 pl-9 pr-3 text-xs focus:border-teal-500 focus:outline-hidden focus:ring-1 focus:ring-teal-500"
            />
          </div>

          {/* Priority Filter */}
          <div>
            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as 'all' | TaskPriority)}
              className="w-full rounded-lg border border-gray-300 py-1.5 px-2.5 text-xs text-gray-700 focus:border-teal-500 focus:outline-hidden focus:ring-1 focus:ring-teal-500"
            >
              <option value="all">All Priorities</option>
              <option value="emergency">Emergency</option>
              <option value="urgent">Urgent</option>
              <option value="routine">Routine</option>
            </select>
          </div>

          {/* Role Filter */}
          <div>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as 'all' | TaskRole)}
              className="w-full rounded-lg border border-gray-300 py-1.5 px-2.5 text-xs text-gray-700 focus:border-teal-500 focus:outline-hidden focus:ring-1 focus:ring-teal-500"
            >
              <option value="all">All Assigned Roles</option>
              <option value="asha_worker">ASHA Worker</option>
              <option value="anm_nurse">ANM Nurse</option>
              <option value="chc_coordinator">CHC Coordinator</option>
              <option value="medical_officer">Medical Officer</option>
              <option value="diagnostic_desk">Diagnostic Desk</option>
            </select>
          </div>

          {/* Task Type Filter */}
          <div>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | TaskType)}
              className="w-full rounded-lg border border-gray-300 py-1.5 px-2.5 text-xs text-gray-700 focus:border-teal-500 focus:outline-hidden focus:ring-1 focus:ring-teal-500"
            >
              <option value="all">All Task Types</option>
              <option value="patient_followup">Patient Follow-Up</option>
              <option value="diagnostic_coordination">Diagnostic Coordination</option>
              <option value="clarification">Specialist Clarification</option>
              <option value="referral_coordination">Referral Coordination</option>
              <option value="other">Other Operational</option>
            </select>
          </div>

          {/* Referral Filter */}
          <div>
            <select
              value={referralFilter}
              onChange={(e) => setReferralFilter(e.target.value)}
              className="w-full rounded-lg border border-gray-300 py-1.5 px-2.5 text-xs text-gray-700 focus:border-teal-500 focus:outline-hidden focus:ring-1 focus:ring-teal-500 truncate"
            >
              <option value="all">All Linked Referrals</option>
              {referrals.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.patient?.name || 'Patient'} ({r.patient?.synthetic_id}) – {r.reason.slice(0, 30)}...
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Task List Section */}
      {loading ? (
        <div className="flex h-64 flex-col items-center justify-center rounded-xl border border-gray-200 bg-white">
          <Loader2 className="h-8 w-8 animate-spin text-teal-600" />
          <p className="mt-2 text-sm text-gray-500">Loading follow-up coordination tasks...</p>
        </div>
      ) : filteredTasks.length === 0 ? (
        <div className="flex h-64 flex-col items-center justify-center rounded-xl border border-dashed border-gray-300 bg-white p-6 text-center">
          <ClipboardList className="h-10 w-10 text-gray-300" />
          <h3 className="mt-2 text-sm font-semibold text-gray-900">No coordination tasks found</h3>
          <p className="mt-1 text-xs text-gray-500 max-w-sm">
            {searchQuery || priorityFilter !== 'all' || roleFilter !== 'all' || statusTab !== 'all'
              ? 'No tasks match your selected filter criteria. Try resetting filters.'
              : 'No follow-up coordination tasks currently active. Click New Coordination Task to create one.'}
          </p>
          {(searchQuery || priorityFilter !== 'all' || roleFilter !== 'all' || statusTab !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setStatusTab('all')
                setSearchQuery('')
                setPriorityFilter('all')
                setRoleFilter('all')
                setTypeFilter('all')
                setReferralFilter('all')
              }}
              className="mt-3 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
          {filteredTasks.map((task) => {
            const isOverdue =
              task.due_date &&
              task.due_date.slice(0, 10) < todayStr &&
              (task.status === 'open' || task.status === 'in_progress')
            const roleMeta = roleLabels[task.assigned_actor_role]
            const typeMeta = taskTypeLabels[task.task_type]
            const priorityMeta = priorityConfig[task.priority]
            const statusMeta = statusConfig[task.status]

            return (
              <div
                key={task.id}
                className={`flex flex-col justify-between rounded-xl border border-gray-200 bg-white p-4 shadow-xs transition-shadow hover:shadow-md border-l-4 ${statusMeta.bg}`}
              >
                <div>
                  {/* Card Header: Badges */}
                  <div className="flex items-center justify-between gap-2">
                    <span className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-semibold ${priorityMeta.badge}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${priorityMeta.dot}`} />
                      {priorityMeta.label}
                    </span>

                    <div className="flex items-center gap-1.5">
                      {isOverdue && (
                        <span className="inline-flex items-center gap-1 rounded bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-800">
                          <AlertTriangle className="h-3 w-3 text-red-600" />
                          Overdue
                        </span>
                      )}
                      <span className={`rounded border px-2 py-0.5 text-[10px] font-medium ${statusMeta.badge}`}>
                        {statusMeta.label}
                      </span>
                    </div>
                  </div>

                  {/* Task Title */}
                  <h3 className="mt-2 text-sm font-bold text-gray-900 line-clamp-2">
                    {task.title}
                  </h3>

                  {/* Task Type badge */}
                  <div className="mt-1.5">
                    <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] ${typeMeta.badge}`}>
                      {typeMeta.label}
                    </span>
                  </div>

                  {/* Description */}
                  {task.description && (
                    <p className="mt-2 text-xs text-gray-600 line-clamp-3">
                      {task.description}
                    </p>
                  )}

                  {/* Context Info */}
                  <div className="mt-3 space-y-1.5 border-t border-gray-100 pt-2.5 text-xs text-gray-500">
                    {/* Patient Context */}
                    <div className="flex items-center gap-1.5">
                      <User className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                      <span className="font-medium text-gray-800 truncate">
                        {task.patient?.name || 'Patient'}
                      </span>
                      <span className="rounded bg-gray-100 px-1 text-[10px] text-gray-500 shrink-0">
                        {task.patient?.synthetic_id}
                      </span>
                      {task.patient?.village && (
                        <span className="text-[10px] text-gray-400 truncate">
                          ({task.patient.village})
                        </span>
                      )}
                    </div>

                    {/* Assigned Actor */}
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs shrink-0">{roleMeta.icon}</span>
                      <span className="text-gray-700 truncate">
                        {task.assigned_actor_name || roleMeta.defaultName}
                      </span>
                      <span className="text-[10px] text-gray-400">
                        • {roleMeta.label.split(' ')[0]}
                      </span>
                    </div>

                    {/* Due Date */}
                    {task.due_date && (
                      <div className={`flex items-center gap-1.5 ${isOverdue ? 'text-red-700 font-semibold' : 'text-gray-500'}`}>
                        <Calendar className="h-3.5 w-3.5 shrink-0" />
                        <span>Due: {task.due_date.slice(0, 10)}</span>
                      </div>
                    )}

                    {/* Completion Info if completed */}
                    {task.status === 'completed' && task.completed_at && (
                      <div className="rounded bg-emerald-50/70 p-2 text-[11px] text-emerald-800 border border-emerald-100 mt-2">
                        <div className="flex items-center gap-1 font-semibold">
                          <Check className="h-3 w-3 text-emerald-600" />
                          Completed by {task.completed_by || 'Frontline Worker'}
                        </div>
                        {task.completion_notes && (
                          <div className="mt-0.5 text-emerald-700 line-clamp-2">
                            "{task.completion_notes}"
                          </div>
                        )}
                      </div>
                    )}

                    {/* Cancellation info if cancelled */}
                    {task.status === 'cancelled' && task.completion_notes && (
                      <div className="rounded bg-gray-50 p-2 text-[11px] text-gray-700 border border-gray-200 mt-2">
                        <div className="font-semibold text-gray-600">Cancellation Note:</div>
                        <div className="mt-0.5 line-clamp-2">"{task.completion_notes}"</div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Card Actions Footer */}
                <div className="mt-4 border-t border-gray-100 pt-3 flex items-center justify-between gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedTask(task)}
                    className="text-xs font-semibold text-teal-700 hover:text-teal-800 hover:underline"
                  >
                    View Details
                  </button>

                  <div className="flex items-center gap-1.5">
                    {task.status === 'open' && (
                      <button
                        type="button"
                        onClick={() => handleStartTask(task)}
                        disabled={actionLoading}
                        className="rounded bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700 border border-blue-200 hover:bg-blue-100 disabled:opacity-50"
                      >
                        Start
                      </button>
                    )}

                    {(task.status === 'open' || task.status === 'in_progress') && (
                      <>
                        <button
                          type="button"
                          onClick={() => openCompleteDialog(task)}
                          disabled={actionLoading}
                          className="flex items-center gap-1 rounded bg-emerald-600 px-2 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 shadow-2xs"
                        >
                          <Check className="h-3 w-3" />
                          Complete
                        </button>
                        <button
                          type="button"
                          onClick={() => openCancelDialog(task)}
                          disabled={actionLoading}
                          className="rounded border border-gray-200 bg-white px-2 py-1 text-xs font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50"
                        >
                          Cancel
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* ------------------------------------------------------------------- */}
      {/* MODAL 1: Create New Follow-up Task */}
      {/* ------------------------------------------------------------------- */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-100 text-teal-700">
                  <ClipboardList className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-gray-900">Create Follow-Up Coordination Task</h3>
                  <p className="text-[11px] text-gray-500">Record structured operational action for rural healthcare journey</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateModalOpen(false)}
                className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {createError && (
              <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                {createError}
              </div>
            )}

            <form onSubmit={handleCreateTask} className="mt-4 space-y-3.5">
              {/* Linked Referral Selector */}
              <div>
                <label className="block text-xs font-semibold text-gray-700">
                  Linked Clinical Referral <span className="text-red-500">*</span>
                </label>
                <select
                  value={newReferralId}
                  onChange={(e) => setNewReferralId(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-gray-300 py-2 px-3 text-xs focus:border-teal-500 focus:outline-hidden focus:ring-1 focus:ring-teal-500"
                >
                  <option value="">-- Select Referral --</option>
                  {referrals.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.patient?.name || 'Patient'} ({r.patient?.synthetic_id}) – {r.reason} ({r.priority})
                    </option>
                  ))}
                </select>
              </div>

              {/* Task Title */}
              <div>
                <label className="block text-xs font-semibold text-gray-700">
                  Task Title <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. Confirm fasting preparation for ultrasound appointment"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  required
                  minLength={3}
                  maxLength={200}
                  className="mt-1 w-full rounded-lg border border-gray-300 py-2 px-3 text-xs focus:border-teal-500 focus:outline-hidden focus:ring-1 focus:ring-teal-500"
                />
              </div>

              {/* Task Type & Priority Row */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700">Task Category</label>
                  <select
                    value={newTaskType}
                    onChange={(e) => setNewTaskType(e.target.value as TaskType)}
                    className="mt-1 w-full rounded-lg border border-gray-300 py-2 px-2.5 text-xs focus:border-teal-500 focus:outline-hidden focus:ring-1 focus:ring-teal-500"
                  >
                    <option value="patient_followup">Patient Follow-Up</option>
                    <option value="diagnostic_coordination">Diagnostic Coordination</option>
                    <option value="clarification">Specialist Clarification</option>
                    <option value="referral_coordination">Referral Coordination</option>
                    <option value="other">Other Operational</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700">Priority</label>
                  <select
                    value={newPriority}
                    onChange={(e) => setNewPriority(e.target.value as TaskPriority)}
                    className="mt-1 w-full rounded-lg border border-gray-300 py-2 px-2.5 text-xs focus:border-teal-500 focus:outline-hidden focus:ring-1 focus:ring-teal-500"
                  >
                    <option value="routine">Routine</option>
                    <option value="urgent">Urgent</option>
                    <option value="emergency">Emergency</option>
                  </select>
                </div>
              </div>

              {/* Role & Actor Assignment Row */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700">Assigned Actor Role</label>
                  <select
                    value={newRole}
                    onChange={(e) => handleRoleChange(e.target.value as TaskRole)}
                    className="mt-1 w-full rounded-lg border border-gray-300 py-2 px-2.5 text-xs focus:border-teal-500 focus:outline-hidden focus:ring-1 focus:ring-teal-500"
                  >
                    <option value="asha_worker">ASHA Worker</option>
                    <option value="anm_nurse">ANM Nurse</option>
                    <option value="chc_coordinator">CHC Referral Coordinator</option>
                    <option value="medical_officer">Primary Medical Officer</option>
                    <option value="diagnostic_desk">Diagnostic Desk / Lab</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700">Assignee Name</label>
                  <input
                    type="text"
                    value={newActorName}
                    onChange={(e) => setNewActorName(e.target.value)}
                    placeholder="e.g. Sunita Devi (ASHA)"
                    className="mt-1 w-full rounded-lg border border-gray-300 py-2 px-3 text-xs focus:border-teal-500 focus:outline-hidden focus:ring-1 focus:ring-teal-500"
                  />
                </div>
              </div>

              {/* Due Date */}
              <div>
                <label className="block text-xs font-semibold text-gray-700">Target Due Date (Optional)</label>
                <input
                  type="date"
                  value={newDueDate}
                  onChange={(e) => setNewDueDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-gray-300 py-2 px-3 text-xs focus:border-teal-500 focus:outline-hidden focus:ring-1 focus:ring-teal-500"
                />
              </div>

              {/* Detailed Description */}
              <div>
                <label className="block text-xs font-semibold text-gray-700">
                  Operational Context / Instructions
                </label>
                <textarea
                  rows={3}
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="Provide explicit operational instructions for the assigned frontline health worker..."
                  className="mt-1 w-full rounded-lg border border-gray-300 py-2 px-3 text-xs focus:border-teal-500 focus:outline-hidden focus:ring-1 focus:ring-teal-500"
                />
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-2 border-t border-gray-100 pt-3">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="rounded-lg border border-gray-300 px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createSubmitting}
                  className="flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50 shadow-xs"
                >
                  {createSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                  Create Task
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------- */}
      {/* MODAL 2: Task Detail View */}
      {/* ------------------------------------------------------------------- */}
      {selectedTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-xl rounded-xl bg-white p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2">
                <span className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-bold ${priorityConfig[selectedTask.priority].badge}`}>
                  <span className={`h-2 w-2 rounded-full ${priorityConfig[selectedTask.priority].dot}`} />
                  {priorityConfig[selectedTask.priority].label} Priority
                </span>
                <span className={`rounded border px-2 py-0.5 text-xs font-medium ${statusConfig[selectedTask.status].badge}`}>
                  {statusConfig[selectedTask.status].label}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTask(null)}
                className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {/* Headline */}
              <div>
                <h2 className="text-base font-bold text-gray-900">{selectedTask.title}</h2>
                <div className="mt-1 flex items-center gap-2 text-xs text-gray-500">
                  <span className={`rounded border px-1.5 py-0.5 text-[10px] ${taskTypeLabels[selectedTask.task_type].badge}`}>
                    {taskTypeLabels[selectedTask.task_type].label}
                  </span>
                  <span>• Task ID: {selectedTask.id.slice(0, 8)}...</span>
                </div>
              </div>

              {/* Instructions */}
              {selectedTask.description && (
                <div className="rounded-lg bg-gray-50 p-3 text-xs text-gray-700 border border-gray-100">
                  <span className="font-semibold text-gray-900">Task Instructions:</span>
                  <p className="mt-1 whitespace-pre-wrap">{selectedTask.description}</p>
                </div>
              )}

              {/* Operational Assignment Info */}
              <div className="grid grid-cols-2 gap-3 rounded-lg border border-gray-200 p-3 text-xs">
                <div>
                  <span className="text-[11px] font-medium text-gray-400 uppercase">Assigned Actor</span>
                  <div className="mt-0.5 font-semibold text-gray-900">
                    {selectedTask.assigned_actor_name || roleLabels[selectedTask.assigned_actor_role].defaultName}
                  </div>
                  <div className="text-[10px] text-gray-500">
                    Role: {roleLabels[selectedTask.assigned_actor_role].label}
                  </div>
                </div>

                <div>
                  <span className="text-[11px] font-medium text-gray-400 uppercase">Target Due Date</span>
                  <div className="mt-0.5 font-semibold text-gray-900">
                    {selectedTask.due_date ? selectedTask.due_date.slice(0, 10) : 'Open Timeline'}
                  </div>
                  <div className="text-[10px] text-gray-500">
                    Created: {selectedTask.created_at ? new Date(selectedTask.created_at).toLocaleDateString() : 'N/A'}
                  </div>
                </div>
              </div>

              {/* Linked Referral Context */}
              {selectedTask.referral && (
                <div className="rounded-lg border border-teal-200 bg-teal-50/40 p-3 text-xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-teal-900">Linked Clinical Referral</span>
                    {onNavigateToReferral && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTask(null)
                          onNavigateToReferral(selectedTask.referral_id)
                        }}
                        className="text-[11px] font-semibold text-teal-700 hover:underline flex items-center gap-1"
                      >
                        View in Referrals <ArrowRight className="h-3 w-3" />
                      </button>
                    )}
                  </div>

                  <div className="text-gray-800">
                    <span className="font-semibold">Reason:</span> {selectedTask.referral.reason}
                  </div>

                  {selectedTask.patient && (
                    <div className="flex items-center gap-2 text-gray-700">
                      <span><span className="font-semibold">Patient:</span> {selectedTask.patient.name} ({selectedTask.patient.synthetic_id})</span>
                      <span>• Age: {selectedTask.patient.age} ({selectedTask.patient.sex})</span>
                      {selectedTask.patient.village && <span>• Village: {selectedTask.patient.village}</span>}
                    </div>
                  )}
                </div>
              )}

              {/* Completion Outcome */}
              {selectedTask.status === 'completed' && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                  <div className="flex items-center gap-1.5 font-bold text-emerald-800">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    Task Completed
                  </div>
                  <div className="mt-1 text-emerald-800">
                    <span className="font-semibold">Recorded by:</span> {selectedTask.completed_by || 'Frontline Worker'}
                    {selectedTask.completed_at && ` on ${new Date(selectedTask.completed_at).toLocaleString()}`}
                  </div>
                  {selectedTask.completion_notes && (
                    <div className="mt-1 bg-white/70 p-2 rounded border border-emerald-200 text-emerald-900">
                      <span className="font-semibold">Outcome Notes:</span> {selectedTask.completion_notes}
                    </div>
                  )}
                </div>
              )}

              {/* Cancellation Outcome */}
              {selectedTask.status === 'cancelled' && (
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs text-gray-800">
                  <div className="flex items-center gap-1.5 font-bold text-gray-700">
                    <Ban className="h-4 w-4 text-gray-500" />
                    Task Cancelled
                  </div>
                  {selectedTask.completion_notes && (
                    <div className="mt-1 text-gray-700">
                      <span className="font-semibold">Rationale:</span> {selectedTask.completion_notes}
                    </div>
                  )}
                </div>
              )}

              {/* Action Bar inside Details */}
              <div className="flex items-center justify-between border-t border-gray-100 pt-3">
                <button
                  type="button"
                  onClick={() => setSelectedTask(null)}
                  className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                >
                  Close
                </button>

                <div className="flex items-center gap-2">
                  {selectedTask.status === 'open' && (
                    <button
                      type="button"
                      onClick={() => handleStartTask(selectedTask)}
                      disabled={actionLoading}
                      className="rounded bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      Start Task
                    </button>
                  )}

                  {(selectedTask.status === 'open' || selectedTask.status === 'in_progress') && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          openCompleteDialog(selectedTask)
                          setSelectedTask(null)
                        }}
                        className="flex items-center gap-1 rounded bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 shadow-2xs"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Complete Task
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          openCancelDialog(selectedTask)
                          setSelectedTask(null)
                        }}
                        className="rounded border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"
                      >
                        Cancel Task
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------- */}
      {/* MODAL 3: Complete Task Dialog */}
      {/* ------------------------------------------------------------------- */}
      {completingTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-100 pb-2.5">
              <div className="flex items-center gap-2 text-emerald-800">
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                <h3 className="text-sm font-bold">Mark Coordination Task as Completed</h3>
              </div>
              <button
                type="button"
                onClick={() => setCompletingTask(null)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-2 text-xs text-gray-600">
              Complete task: <span className="font-semibold text-gray-900">{completingTask.title}</span>. This appends a TaskCompleted audit event to the referral timeline.
            </p>

            <div className="mt-3 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-gray-700">Completed By (Actor)</label>
                <input
                  type="text"
                  value={completionActor}
                  onChange={(e) => setCompletionActor(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-gray-300 py-1.5 px-3 text-xs focus:border-teal-500 focus:outline-hidden focus:ring-1 focus:ring-teal-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700">Completion Notes / Operational Findings</label>
                <textarea
                  rows={3}
                  placeholder="Record summary of action taken (e.g., patient home visited, vital signs logged, specimen delivered)..."
                  value={completionNotes}
                  onChange={(e) => setCompletionNotes(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-gray-300 py-1.5 px-3 text-xs focus:border-teal-500 focus:outline-hidden focus:ring-1 focus:ring-teal-500"
                />
              </div>
            </div>

            <div className="mt-4 flex items-center justify-end gap-2 border-t border-gray-100 pt-3">
              <button
                type="button"
                onClick={() => setCompletingTask(null)}
                className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmComplete}
                disabled={actionLoading}
                className="flex items-center gap-1 rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {actionLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                Confirm Completion
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------- */}
      {/* MODAL 4: Cancel Task Dialog */}
      {/* ------------------------------------------------------------------- */}
      {cancellingTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-100 pb-2.5">
              <div className="flex items-center gap-2 text-red-800">
                <Ban className="h-5 w-5 text-red-600" />
                <h3 className="text-sm font-bold">Cancel Coordination Task</h3>
              </div>
              <button
                type="button"
                onClick={() => setCancellingTask(null)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-2 text-xs text-gray-600">
              Cancel task: <span className="font-semibold text-gray-900">{cancellingTask.title}</span>. Cancellation is terminal and preserves the recorded audit history.
            </p>

            <div className="mt-3">
              <label className="block text-xs font-semibold text-gray-700">Cancellation Reason</label>
              <textarea
                rows={3}
                placeholder="Why is this operational follow-up task being cancelled (e.g., patient relocated, alternative test ordered)?"
                value={cancellationNotes}
                onChange={(e) => setCancellationNotes(e.target.value)}
                className="mt-1 w-full rounded-lg border border-gray-300 py-1.5 px-3 text-xs focus:border-teal-500 focus:outline-hidden focus:ring-1 focus:ring-teal-500"
              />
            </div>

            <div className="mt-4 flex items-center justify-end gap-2 border-t border-gray-100 pt-3">
              <button
                type="button"
                onClick={() => setCancellingTask(null)}
                className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
              >
                Back
              </button>
              <button
                type="button"
                onClick={handleConfirmCancel}
                disabled={actionLoading}
                className="flex items-center gap-1 rounded-lg bg-red-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {actionLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Ban className="h-3.5 w-3.5" />}
                Confirm Cancellation
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
