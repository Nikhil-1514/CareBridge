import { useState, useEffect } from 'react'
import {
  Activity,
  Search,
  PlusCircle,
  Calendar,
  Clock,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  FileText,
  Building2,
  User,
  RefreshCw,
  Loader2,
  Eye,
  X,
  Radio,
} from 'lucide-react'
import {
  getDiagnosticRequests,
  getDiagnosticCapabilities,
  getDiagnosticAvailability,
  createDiagnosticRequest,
  scheduleDiagnosticRequest,
  recordDiagnosticResults,
  cancelDiagnosticRequest,
  submitAvailabilityReport,
  getReferrals,
  getFacilities,
  generateEventId,
  ApiError,
} from '../api/client'
import type {
  DiagnosticRequest,
  DiagnosticCapability,
  DiagnosticAvailabilityReport,
  Referral,
  Facility,
  DiagnosticStatus,
  DiagnosticCategory,
  AvailabilityStatus,
  ReferralPriority,
} from '../api/types'

const statusBadges: Record<
  DiagnosticStatus,
  { label: string; bg: string; text: string; icon: React.ComponentType<{ className?: string }> }
> = {
  requested: {
    label: 'Awaiting Slot',
    bg: 'bg-amber-50 border-amber-200',
    text: 'text-amber-800',
    icon: Clock,
  },
  scheduled: {
    label: 'Scheduled',
    bg: 'bg-blue-50 border-blue-200',
    text: 'text-blue-800',
    icon: Calendar,
  },
  completed: {
    label: 'Results Available',
    bg: 'bg-emerald-50 border-emerald-200',
    text: 'text-emerald-800',
    icon: CheckCircle2,
  },
  cancelled: {
    label: 'Cancelled',
    bg: 'bg-gray-100 border-gray-300',
    text: 'text-gray-700',
    icon: XCircle,
  },
}

const availabilityBadges: Record<
  AvailabilityStatus,
  { label: string; bg: string; text: string; dot: string }
> = {
  operational: {
    label: 'Operational',
    bg: 'bg-emerald-50 border-emerald-200',
    text: 'text-emerald-800',
    dot: 'bg-emerald-500',
  },
  limited_capacity: {
    label: 'Limited Capacity',
    bg: 'bg-amber-50 border-amber-200',
    text: 'text-amber-800',
    dot: 'bg-amber-500',
  },
  unavailable: {
    label: 'Unavailable',
    bg: 'bg-rose-50 border-rose-200',
    text: 'text-rose-800',
    dot: 'bg-rose-500',
  },
  maintenance: {
    label: 'Under Maintenance',
    bg: 'bg-purple-50 border-purple-200',
    text: 'text-purple-800',
    dot: 'bg-purple-500',
  },
}

const priorityBadges: Record<ReferralPriority, { label: string; bg: string; text: string }> = {
  emergency: { label: 'Emergency', bg: 'bg-red-50 border-red-200', text: 'text-red-700' },
  urgent: { label: 'Urgent', bg: 'bg-amber-50 border-amber-200', text: 'text-amber-700' },
  routine: { label: 'Routine', bg: 'bg-emerald-50 border-emerald-200', text: 'text-emerald-700' },
}

export default function DiagnosticsWorkspace() {
  const [activeTab, setActiveTab] = useState<'requests' | 'availability'>('requests')

  // Data states
  const [requests, setRequests] = useState<DiagnosticRequest[]>([])
  const [capabilities, setCapabilities] = useState<DiagnosticCapability[]>([])
  const [availability, setAvailability] = useState<DiagnosticAvailabilityReport[]>([])
  const [referrals, setReferrals] = useState<Referral[]>([])
  const [facilities, setFacilities] = useState<Facility[]>([])

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Filters
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | DiagnosticStatus>('all')
  const [categoryFilter, setCategoryFilter] = useState<'all' | DiagnosticCategory>('all')
  const [facilityFilter, setFacilityFilter] = useState<string>('all')

  // Selected request detail drawer
  const [selectedRequest, setSelectedRequest] = useState<DiagnosticRequest | null>(null)

  // Modals
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false)
  const [isResultModalOpen, setIsResultModalOpen] = useState(false)
  const [isUpdateAvailModalOpen, setIsUpdateAvailModalOpen] = useState(false)
  const [targetReqForAction, setTargetReqForAction] = useState<DiagnosticRequest | null>(null)

  // Form states - Create Request
  const [selectedRefId, setSelectedRefId] = useState('')
  const [selectedFacilityId, setSelectedFacilityId] = useState('')
  const [selectedServiceCode, setSelectedServiceCode] = useState('')
  const [selectedServiceName, setSelectedServiceName] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<DiagnosticCategory>('radiology')
  const [clinicalIndication, setClinicalIndication] = useState('')
  const [reqPriority, setReqPriority] = useState<ReferralPriority>('routine')
  const [initialScheduledDate, setInitialScheduledDate] = useState('')
  const [requestNotes, setRequestNotes] = useState('')
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)

  // Form states - Schedule
  const [scheduleDate, setScheduleDate] = useState('')
  const [scheduleNotes, setScheduleNotes] = useState('')
  const [scheduling, setScheduling] = useState(false)
  const [scheduleError, setScheduleError] = useState<string | null>(null)

  // Form states - Record Results
  const [resultSummary, setResultSummary] = useState('')
  const [performingTech, setPerformingTech] = useState('')
  const [docRefId, setDocRefId] = useState('')
  const [resultNotes, setResultNotes] = useState('')
  const [recordingResult, setRecordingResult] = useState(false)
  const [resultError, setResultError] = useState<string | null>(null)

  // Form states - Update Availability
  const [availFacilityId, setAvailFacilityId] = useState('')
  const [availServiceCode, setAvailServiceCode] = useState('')
  const [availStatus, setAvailStatus] = useState<AvailabilityStatus>('operational')
  const [availReportedBy, setAvailReportedBy] = useState('')
  const [availNotes, setAvailNotes] = useState('')
  const [submittingAvail, setSubmittingAvail] = useState(false)
  const [availError, setAvailError] = useState<string | null>(null)

  // Load all initial diagnostic data
  const loadData = async () => {
    setLoading(true)
    setError(null)
    try {
      const [reqs, caps, avails, refs, facs] = await Promise.all([
        getDiagnosticRequests(),
        getDiagnosticCapabilities(),
        getDiagnosticAvailability(),
        getReferrals(),
        getFacilities(),
      ])
      setRequests(reqs)
      setCapabilities(caps)
      setAvailability(avails)
      setReferrals(refs)
      setFacilities(facs)

      // Sync selected request if open
      if (selectedRequest) {
        const updated = reqs.find((r) => r.id === selectedRequest.id)
        if (updated) setSelectedRequest(updated)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load diagnostic workspace data')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  // Auto-fill facility and service when referral is chosen in create modal
  const handleReferralChange = (refId: string) => {
    setSelectedRefId(refId)
    const ref = referrals.find((r) => r.id === refId)
    if (ref) {
      setSelectedFacilityId(ref.destination_facility_id)
      setClinicalIndication(`Diagnostic workup for referral: ${ref.reason}`)
      setReqPriority(ref.priority)
    }
  }

  // Auto-fill service name & category when service code changes
  const handleServiceChange = (serviceCode: string) => {
    setSelectedServiceCode(serviceCode)
    const cap = capabilities.find(
      (c) => c.service_code === serviceCode && (selectedFacilityId ? c.facility_id === selectedFacilityId : true)
    )
    if (cap) {
      setSelectedServiceName(cap.service_name)
      setSelectedCategory(cap.category)
    }
  }

  // Submit New Diagnostic Request
  const handleCreateRequest = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedRefId || !selectedFacilityId || !selectedServiceCode || !clinicalIndication.trim()) {
      setCreateError('Please fill in all mandatory fields.')
      return
    }

    setCreating(true)
    setCreateError(null)

    try {
      const eventId = generateEventId()
      await createDiagnosticRequest({
        referral_id: selectedRefId,
        facility_id: selectedFacilityId,
        service_code: selectedServiceCode,
        service_name: selectedServiceName || selectedServiceCode,
        category: selectedCategory,
        clinical_indication: clinicalIndication.trim(),
        priority: reqPriority,
        scheduled_date: initialScheduledDate.trim() || undefined,
        notes: requestNotes.trim() || undefined,
        requesting_actor: 'Frontline Healthcare Team',
        event_id: eventId,
      })

      setIsCreateModalOpen(false)
      resetCreateForm()
      await loadData()
    } catch (err) {
      if (err instanceof ApiError) {
        setCreateError(err.detail)
      } else {
        setCreateError('Failed to create diagnostic request.')
      }
    } finally {
      setCreating(false)
    }
  }

  const resetCreateForm = () => {
    setSelectedRefId('')
    setSelectedFacilityId('')
    setSelectedServiceCode('')
    setSelectedServiceName('')
    setSelectedCategory('radiology')
    setClinicalIndication('')
    setReqPriority('routine')
    setInitialScheduledDate('')
    setRequestNotes('')
    setCreateError(null)
  }

  // Open Schedule Modal
  const openScheduleModal = (req: DiagnosticRequest) => {
    setTargetReqForAction(req)
    setScheduleDate(req.scheduled_date || '')
    setScheduleNotes('')
    setScheduleError(null)
    setIsScheduleModalOpen(true)
  }

  // Handle Schedule Submit
  const handleScheduleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!targetReqForAction || !scheduleDate.trim()) {
      setScheduleError('Please enter a scheduled date or slot.')
      return
    }

    setScheduling(true)
    setScheduleError(null)

    try {
      await scheduleDiagnosticRequest(targetReqForAction.id, {
        scheduled_date: scheduleDate.trim(),
        notes: scheduleNotes.trim() || undefined,
        actor_name: 'Diagnostic Scheduling Coordinator',
        event_id: generateEventId(),
      })

      setIsScheduleModalOpen(false)
      setTargetReqForAction(null)
      await loadData()
    } catch (err) {
      setScheduleError(err instanceof ApiError ? err.detail : 'Failed to schedule diagnostic request.')
    } finally {
      setScheduling(false)
    }
  }

  // Open Result Modal
  const openResultModal = (req: DiagnosticRequest) => {
    setTargetReqForAction(req)
    setResultSummary(req.result_summary || '')
    setPerformingTech(req.performing_technician_or_lab || '')
    setDocRefId(req.document_reference_id || `SYN-DOC-DIAG-${Math.floor(1000 + Math.random() * 9000)}`)
    setResultNotes('')
    setResultError(null)
    setIsResultModalOpen(true)
  }

  // Handle Result Submit
  const handleResultSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!targetReqForAction || !resultSummary.trim() || !performingTech.trim()) {
      setResultError('Please provide findings summary and performing technician/lab details.')
      return
    }

    setRecordingResult(true)
    setResultError(null)

    try {
      await recordDiagnosticResults(targetReqForAction.id, {
        result_summary: resultSummary.trim(),
        performing_technician_or_lab: performingTech.trim(),
        document_reference_id: docRefId.trim() || undefined,
        notes: resultNotes.trim() || undefined,
        event_id: generateEventId(),
      })

      setIsResultModalOpen(false)
      setTargetReqForAction(null)
      await loadData()
    } catch (err) {
      setResultError(err instanceof ApiError ? err.detail : 'Failed to record diagnostic results.')
    } finally {
      setRecordingResult(false)
    }
  }

  // Handle Cancel Request
  const handleCancelRequest = async (req: DiagnosticRequest) => {
    if (!window.confirm(`Are you sure you want to cancel the diagnostic request for '${req.service_name}'?`)) {
      return
    }

    try {
      await cancelDiagnosticRequest(req.id, 'Cancelled via coordination workspace')
      await loadData()
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to cancel request')
    }
  }

  // Handle Availability Update Submit
  const handleUpdateAvailabilitySubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!availFacilityId || !availServiceCode || !availReportedBy.trim()) {
      setAvailError('Please fill in facility, service, and reporter name.')
      return
    }

    setSubmittingAvail(true)
    setAvailError(null)

    try {
      await submitAvailabilityReport({
        facility_id: availFacilityId,
        service_code: availServiceCode,
        operational_status: availStatus,
        reported_by: availReportedBy.trim(),
        limitations_notes: availNotes.trim() || undefined,
      })

      setIsUpdateAvailModalOpen(false)
      setAvailNotes('')
      await loadData()
    } catch (err) {
      setAvailError(err instanceof ApiError ? err.detail : 'Failed to submit availability report.')
    } finally {
      setSubmittingAvail(false)
    }
  }

  // Filter requests
  const filteredRequests = requests.filter((r) => {
    if (statusFilter !== 'all' && r.status !== statusFilter) return false
    if (categoryFilter !== 'all' && r.category !== categoryFilter) return false
    if (facilityFilter !== 'all' && r.facility_id !== facilityFilter) return false

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      const matchPatient = r.patient?.name.toLowerCase().includes(q) || r.patient?.synthetic_id.toLowerCase().includes(q)
      const matchService = r.service_name.toLowerCase().includes(q) || r.service_code.toLowerCase().includes(q)
      const matchFacility = r.facility?.name.toLowerCase().includes(q)
      const matchIndication = r.clinical_indication.toLowerCase().includes(q)
      return matchPatient || matchService || matchFacility || matchIndication
    }

    return true
  })

  // Filter capabilities & availability
  const filteredCapabilities = capabilities.filter((c) => {
    if (facilityFilter !== 'all' && c.facility_id !== facilityFilter) return false
    if (categoryFilter !== 'all' && c.category !== categoryFilter) return false
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      return (
        c.service_name.toLowerCase().includes(q) ||
        c.service_code.toLowerCase().includes(q) ||
        c.facility?.name.toLowerCase().includes(q)
      )
    }
    return true
  })

  // Metrics
  const totalReqs = requests.length
  const awaitingSlot = requests.filter((r) => r.status === 'requested').length
  const scheduledCount = requests.filter((r) => r.status === 'scheduled').length
  const completedCount = requests.filter((r) => r.status === 'completed').length

  return (
    <div className="space-y-6">
      {/* Informational Safety & Provenance Banner */}
      <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-4">
        <div className="flex items-start gap-3">
          <Activity className="mt-0.5 h-5 w-5 flex-shrink-0 text-teal-700" />
          <div className="text-sm text-teal-900">
            <span className="font-semibold">Diagnostic Coordination Protocol (Stage 6):</span> Coordinate
            diagnostic investigations linked to rural referrals.
            <div className="mt-1 text-xs text-teal-800">
              Facility availability is self-reported by clinical staff and provenance-tagged with source
              and timestamps (not live automated inventory). Results are purely observational metadata with
              synthetic identifiers — no automated clinical diagnosis or interpretation.
            </div>
          </div>
        </div>
      </div>

      {/* Top Metrics Cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-gray-500">
            <span>Total Orders</span>
            <Activity className="h-4 w-4 text-teal-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-gray-900">{totalReqs}</p>
          <p className="mt-0.5 text-xs text-gray-500">Across {facilities.length} network facilities</p>
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-amber-800">
            <span>Awaiting Scheduling</span>
            <Clock className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-amber-900">{awaitingSlot}</p>
          <p className="mt-0.5 text-xs text-amber-700">Pending appointment slot</p>
        </div>

        <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-blue-800">
            <span>Confirmed Scheduled</span>
            <Calendar className="h-4 w-4 text-blue-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-blue-900">{scheduledCount}</p>
          <p className="mt-0.5 text-xs text-blue-700">Patient slot assigned</p>
        </div>

        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-emerald-800">
            <span>Results Available</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-emerald-900">{completedCount}</p>
          <p className="mt-0.5 text-xs text-emerald-700">Observational report ready</p>
        </div>
      </div>

      {/* Main Workspace Navigation Bar */}
      <div className="flex flex-col gap-4 border-b border-gray-200 pb-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveTab('requests')}
            className={`flex items-center gap-2 border-b-2 px-3.5 py-2 text-sm font-semibold transition-colors ${
              activeTab === 'requests'
                ? 'border-teal-600 text-teal-700'
                : 'border-transparent text-gray-500 hover:text-gray-900'
            }`}
          >
            <FileText className="h-4 w-4" />
            Diagnostic Requests & Tracking
            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700">
              {requests.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('availability')}
            className={`flex items-center gap-2 border-b-2 px-3.5 py-2 text-sm font-semibold transition-colors ${
              activeTab === 'availability'
                ? 'border-teal-600 text-teal-700'
                : 'border-transparent text-gray-500 hover:text-gray-900'
            }`}
          >
            <Radio className="h-4 w-4" />
            Facility Capabilities & Availability
            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700">
              {capabilities.length}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={loadData}
            title="Refresh diagnostic workspace"
            className="flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 shadow-sm"
          >
            <RefreshCw className="h-3.5 w-3.5 text-gray-500" />
            Refresh
          </button>

          {activeTab === 'requests' ? (
            <button
              onClick={() => {
                resetCreateForm()
                setIsCreateModalOpen(true)
              }}
              className="flex items-center gap-1.5 rounded-lg bg-teal-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-teal-700 transition-colors"
            >
              <PlusCircle className="h-4 w-4" />
              Order Diagnostic
            </button>
          ) : (
            <button
              onClick={() => {
                setAvailFacilityId(facilities[0]?.id || '')
                setAvailServiceCode(capabilities[0]?.service_code || 'USG_ABDOMEN')
                setAvailReportedBy('Lab In-charge')
                setAvailNotes('')
                setIsUpdateAvailModalOpen(true)
              }}
              className="flex items-center gap-1.5 rounded-lg bg-teal-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-teal-700 transition-colors"
            >
              <PlusCircle className="h-4 w-4" />
              Report Availability
            </button>
          )}
        </div>
      </div>

      {/* Global Filter Bar */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
          <input
            type="text"
            placeholder="Search service, patient, facility, or indication..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full rounded-lg border border-gray-300 pl-9 pr-3 py-1.5 text-xs placeholder-gray-400 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
          />
        </div>

        {activeTab === 'requests' && (
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-medium text-gray-500">Status:</span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-700 focus:border-teal-500 focus:outline-none"
            >
              <option value="all">All Statuses</option>
              <option value="requested">Awaiting Slot</option>
              <option value="scheduled">Scheduled</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
        )}

        <div className="flex items-center gap-1.5">
          <span className="text-xs font-medium text-gray-500">Category:</span>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as any)}
            className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-700 focus:border-teal-500 focus:outline-none"
          >
            <option value="all">All Modalities</option>
            <option value="radiology">Radiology & Imaging</option>
            <option value="laboratory">Laboratory / Pathology</option>
            <option value="cardiology">Cardiology / ECG</option>
            <option value="pathology">Microbiology / TB</option>
          </select>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-xs font-medium text-gray-500">Facility:</span>
          <select
            value={facilityFilter}
            onChange={(e) => setFacilityFilter(e.target.value)}
            className="max-w-[180px] truncate rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-700 focus:border-teal-500 focus:outline-none"
          >
            <option value="all">All Facilities</option>
            {facilities.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Main Content Area */}
      {loading ? (
        <div className="flex h-64 flex-col items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white">
          <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
          <p className="text-xs text-gray-500">Loading diagnostic coordination data...</p>
        </div>
      ) : error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-center">
          <AlertTriangle className="mx-auto h-6 w-6 text-red-600" />
          <p className="mt-1 text-sm font-semibold text-red-800">Error loading diagnostics</p>
          <p className="mt-0.5 text-xs text-red-600">{error}</p>
          <button
            onClick={loadData}
            className="mt-3 inline-flex items-center gap-1 rounded bg-red-600 px-3 py-1 text-xs text-white hover:bg-red-700"
          >
            Retry
          </button>
        </div>
      ) : activeTab === 'requests' ? (
        /* TAB 1: DIAGNOSTIC REQUESTS QUEUE */
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Requests Table (2 cols) */}
          <div className="lg:col-span-2">
            <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
              <div className="border-b border-gray-200 bg-gray-50/50 px-4 py-3">
                <h3 className="text-sm font-semibold text-gray-900">
                  Diagnostic Service Orders ({filteredRequests.length})
                </h3>
              </div>

              {filteredRequests.length === 0 ? (
                <div className="p-8 text-center">
                  <Activity className="mx-auto h-8 w-8 text-gray-300" />
                  <p className="mt-2 text-sm font-medium text-gray-900">No diagnostic requests found</p>
                  <p className="mt-0.5 text-xs text-gray-500">
                    Adjust filters or create a new diagnostic order for a referral.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-gray-200">
                  {filteredRequests.map((req) => {
                    const statusConf = statusBadges[req.status]
                    const priorityConf = priorityBadges[req.priority]
                    const StatusIcon = statusConf.icon
                    const isSelected = selectedRequest?.id === req.id

                    return (
                      <div
                        key={req.id}
                        onClick={() => setSelectedRequest(req)}
                        className={`cursor-pointer p-4 transition-colors hover:bg-gray-50/80 ${
                          isSelected ? 'bg-teal-50/40 ring-1 ring-inset ring-teal-500' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-gray-900">{req.service_name}</span>
                              <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-gray-600">
                                {req.category}
                              </span>
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-medium border ${priorityConf.bg} ${priorityConf.text}`}
                              >
                                {priorityConf.label}
                              </span>
                            </div>

                            <p className="text-xs text-gray-600 line-clamp-1">
                              <span className="font-medium text-gray-900">Indication:</span> {req.clinical_indication}
                            </p>

                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500 pt-1">
                              <span className="flex items-center gap-1">
                                <User className="h-3.5 w-3.5 text-gray-400" />
                                {req.patient?.name || 'Unknown'} ({req.patient?.synthetic_id})
                              </span>
                              <span className="flex items-center gap-1">
                                <Building2 className="h-3.5 w-3.5 text-gray-400" />
                                {req.facility?.name || 'Assigned Facility'}
                              </span>
                              {req.scheduled_date && (
                                <span className="flex items-center gap-1 text-blue-700 font-medium">
                                  <Calendar className="h-3.5 w-3.5" />
                                  {req.scheduled_date}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-col items-end gap-2 flex-shrink-0">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium border ${statusConf.bg} ${statusConf.text}`}
                            >
                              <StatusIcon className="h-3 w-3" />
                              {statusConf.label}
                            </span>

                            {/* Action Buttons */}
                            <div
                              className="flex items-center gap-1 pt-1"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {req.status === 'requested' && (
                                <button
                                  onClick={() => openScheduleModal(req)}
                                  className="rounded border border-blue-300 bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700 hover:bg-blue-100"
                                >
                                  Schedule
                                </button>
                              )}

                              {(req.status === 'requested' || req.status === 'scheduled') && (
                                <button
                                  onClick={() => openResultModal(req)}
                                  className="rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100"
                                >
                                  Record Results
                                </button>
                              )}

                              {req.status !== 'completed' && req.status !== 'cancelled' && (
                                <button
                                  onClick={() => handleCancelRequest(req)}
                                  className="rounded border border-gray-200 bg-white px-2 py-0.5 text-[11px] font-medium text-gray-500 hover:text-red-600 hover:border-red-300"
                                >
                                  Cancel
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Request Detail Panel (1 col) */}
          <div className="lg:col-span-1">
            {selectedRequest ? (
              <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm space-y-4 sticky top-6">
                <div className="flex items-start justify-between border-b border-gray-100 pb-3">
                  <div>
                    <span className="text-[10px] font-medium uppercase tracking-wider text-teal-700">
                      Order Specification
                    </span>
                    <h3 className="text-base font-bold text-gray-900">{selectedRequest.service_name}</h3>
                    <p className="text-xs text-gray-500">Service Code: {selectedRequest.service_code}</p>
                  </div>
                  <button
                    onClick={() => setSelectedRequest(null)}
                    className="text-gray-400 hover:text-gray-600"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Status Box */}
                <div className="rounded-lg bg-gray-50 p-3 text-xs space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-gray-500">Status:</span>
                    <span className="font-semibold text-gray-900 capitalize">
                      {statusBadges[selectedRequest.status].label}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-500">Priority:</span>
                    <span className="font-semibold uppercase text-gray-800">{selectedRequest.priority}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-500">Ordered By:</span>
                    <span className="text-gray-700">{selectedRequest.requesting_actor}</span>
                  </div>
                </div>

                {/* Patient Context */}
                <div className="text-xs space-y-1">
                  <p className="font-semibold text-gray-800">Synthetic Patient Context:</p>
                  <p className="text-gray-700 font-medium">
                    {selectedRequest.patient?.name} ({selectedRequest.patient?.age}y, {selectedRequest.patient?.sex})
                  </p>
                  <p className="text-gray-500">
                    ID: {selectedRequest.patient?.synthetic_id} • Village: {selectedRequest.patient?.village}
                  </p>
                </div>

                {/* Clinical Indication */}
                <div className="text-xs space-y-1">
                  <p className="font-semibold text-gray-800">Clinical Indication:</p>
                  <p className="rounded bg-amber-50/60 p-2 text-amber-900 border border-amber-200/60">
                    {selectedRequest.clinical_indication}
                  </p>
                </div>

                {/* Performing Facility */}
                <div className="text-xs space-y-1">
                  <p className="font-semibold text-gray-800">Performing Diagnostic Facility:</p>
                  <p className="text-gray-700">{selectedRequest.facility?.name}</p>
                  <p className="text-gray-500">District: {selectedRequest.facility?.district}</p>
                </div>

                {/* Appointment Schedule */}
                {selectedRequest.scheduled_date && (
                  <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-3 text-xs">
                    <p className="font-semibold text-blue-900">Confirmed Appointment Slot:</p>
                    <p className="mt-0.5 text-blue-800 font-medium">{selectedRequest.scheduled_date}</p>
                    {selectedRequest.notes && (
                      <p className="mt-1 text-[11px] text-blue-700 italic">Notes: {selectedRequest.notes}</p>
                    )}
                  </div>
                )}

                {/* Results Section */}
                {selectedRequest.status === 'completed' && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 text-xs space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-emerald-900 flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                        Observational Findings
                      </span>
                      <span className="text-[10px] text-emerald-700 bg-emerald-100/70 px-1.5 py-0.5 rounded">
                        {selectedRequest.document_reference_id}
                      </span>
                    </div>

                    <p className="text-emerald-950 font-medium whitespace-pre-line bg-white/70 p-2 rounded border border-emerald-200">
                      {selectedRequest.result_summary}
                    </p>

                    <div className="text-[11px] text-emerald-800">
                      <span>Recorded by: {selectedRequest.performing_technician_or_lab}</span>
                    </div>
                  </div>
                )}

                {/* Quick Action in Panel */}
                <div className="pt-2 flex flex-col gap-2">
                  {selectedRequest.status === 'requested' && (
                    <button
                      onClick={() => openScheduleModal(selectedRequest)}
                      className="w-full rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 text-center shadow-sm"
                    >
                      Assign Schedule Slot
                    </button>
                  )}
                  {(selectedRequest.status === 'requested' || selectedRequest.status === 'scheduled') && (
                    <button
                      onClick={() => openResultModal(selectedRequest)}
                      className="w-full rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 text-center shadow-sm"
                    >
                      Record Observational Findings
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-gray-300 p-8 text-center text-xs text-gray-500">
                <Eye className="mx-auto h-8 w-8 text-gray-300 mb-2" />
                Select any diagnostic order from the queue to inspect full clinical details, scheduling, and observational report.
              </div>
            )}
          </div>
        </div>
      ) : (
        /* TAB 2: FACILITY CAPABILITIES & AVAILABILITY REPORTS */
        <div className="space-y-6">
          <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <h3 className="text-sm font-semibold text-gray-900 mb-1">
              Network Diagnostic Offerings & Self-Reported Availability
            </h3>
            <p className="text-xs text-gray-500">
              Each facility publishes supported clinical modalities along with time-qualified availability status and operational constraints.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredCapabilities.map((cap) => {
              // Find latest availability report for this service at this facility
              const availReport = availability.find(
                (a) => a.facility_id === cap.facility_id && a.service_code === cap.service_code
              )
              const statusKey = availReport?.operational_status || 'operational'
              const availBadge = availabilityBadges[statusKey]

              return (
                <div
                  key={cap.id}
                  className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm hover:border-teal-300 transition-all space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-teal-700">
                        {cap.category}
                      </span>
                      <h4 className="mt-1 font-bold text-gray-900 text-sm">{cap.service_name}</h4>
                      <p className="text-xs text-gray-500 flex items-center gap-1 mt-0.5">
                        <Building2 className="h-3 w-3 text-gray-400" />
                        {cap.facility?.name}
                      </p>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium border ${availBadge.bg} ${availBadge.text}`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${availBadge.dot}`} />
                      {availBadge.label}
                    </span>
                  </div>

                  <p className="text-xs text-gray-600 line-clamp-2">{cap.description}</p>

                  {/* Availability Provenance Details */}
                  {availReport ? (
                    <div className="rounded-lg bg-gray-50 p-2.5 text-xs text-gray-600 space-y-1 border border-gray-100">
                      <div className="text-[11px] font-medium text-gray-800">
                        Operational Status Report:
                      </div>
                      {availReport.limitations_notes ? (
                        <p className="text-[11px] text-gray-700 italic">"{availReport.limitations_notes}"</p>
                      ) : (
                        <p className="text-[11px] text-gray-500">Standard operational capacity.</p>
                      )}
                      <div className="pt-1 flex items-center justify-between text-[10px] text-gray-500 border-t border-gray-200/60">
                        <span>Reported by: {availReport.reported_by}</span>
                        <span>{new Date(availReport.reported_at || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded bg-gray-50 p-2 text-[11px] text-gray-400 italic">
                      No specific availability reports filed today; assumed baseline capacity.
                    </div>
                  )}

                  <div className="pt-1 flex items-center justify-between">
                    <span className="text-[10px] font-mono text-gray-400">{cap.service_code}</span>
                    <button
                      onClick={() => {
                        setSelectedRefId(referrals[0]?.id || '')
                        setSelectedFacilityId(cap.facility_id)
                        setSelectedServiceCode(cap.service_code)
                        setSelectedServiceName(cap.service_name)
                        setSelectedCategory(cap.category)
                        setIsCreateModalOpen(true)
                      }}
                      className="text-xs font-semibold text-teal-700 hover:text-teal-800"
                    >
                      Order Test &rarr;
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* MODAL 1: ORDER DIAGNOSTIC TEST */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-gray-900">Order Diagnostic Investigation</h3>
                <p className="text-xs text-gray-500">Attach clinical investigation order to active referral</p>
              </div>
              <button
                onClick={() => setIsCreateModalOpen(false)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {createError && (
              <div className="rounded-lg bg-red-50 p-3 text-xs text-red-700 border border-red-200">
                {createError}
              </div>
            )}

            <form onSubmit={handleCreateRequest} className="space-y-3.5 text-xs">
              {/* Select Referral */}
              <div>
                <label className="block font-semibold text-gray-800 mb-1">
                  Clinical Referral (Patient) *
                </label>
                <select
                  value={selectedRefId}
                  onChange={(e) => handleReferralChange(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 p-2 text-xs focus:border-teal-500 focus:outline-none"
                  required
                >
                  <option value="">-- Choose Referral --</option>
                  {referrals.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.patient?.name} ({r.patient?.synthetic_id}) – {r.reason}
                    </option>
                  ))}
                </select>
              </div>

              {/* Performing Facility */}
              <div>
                <label className="block font-semibold text-gray-800 mb-1">
                  Performing Facility *
                </label>
                <select
                  value={selectedFacilityId}
                  onChange={(e) => setSelectedFacilityId(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 p-2 text-xs focus:border-teal-500 focus:outline-none"
                  required
                >
                  <option value="">-- Choose Performing Facility --</option>
                  {facilities.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} ({f.facility_type}, {f.district})
                    </option>
                  ))}
                </select>
              </div>

              {/* Diagnostic Modality / Capability */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-gray-800 mb-1">
                    Diagnostic Service *
                  </label>
                  <select
                    value={selectedServiceCode}
                    onChange={(e) => handleServiceChange(e.target.value)}
                    className="w-full rounded-lg border border-gray-300 p-2 text-xs focus:border-teal-500 focus:outline-none"
                    required
                  >
                    <option value="">-- Select Service --</option>
                    {capabilities
                      .filter((c) => (selectedFacilityId ? c.facility_id === selectedFacilityId : true))
                      .map((c) => (
                        <option key={c.id} value={c.service_code}>
                          {c.service_name} ({c.service_code})
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-gray-800 mb-1">Priority *</label>
                  <select
                    value={reqPriority}
                    onChange={(e) => setReqPriority(e.target.value as ReferralPriority)}
                    className="w-full rounded-lg border border-gray-300 p-2 text-xs focus:border-teal-500 focus:outline-none"
                  >
                    <option value="routine">Routine</option>
                    <option value="urgent">Urgent</option>
                    <option value="emergency">Emergency / STAT</option>
                  </select>
                </div>
              </div>

              {/* Clinical Indication */}
              <div>
                <label className="block font-semibold text-gray-800 mb-1">
                  Clinical Indication & Specific Question *
                </label>
                <textarea
                  rows={2}
                  value={clinicalIndication}
                  onChange={(e) => setClinicalIndication(e.target.value)}
                  placeholder="e.g. RUQ pain with positive Murphy sign; evaluate for gallstones."
                  className="w-full rounded-lg border border-gray-300 p-2 text-xs focus:border-teal-500 focus:outline-none"
                  required
                />
              </div>

              {/* Optional Scheduled Date */}
              <div>
                <label className="block font-semibold text-gray-800 mb-1">
                  Appointment Date / Slot (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Tomorrow, 10:30 AM (or leave blank for later scheduling)"
                  value={initialScheduledDate}
                  onChange={(e) => setInitialScheduledDate(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 p-2 text-xs focus:border-teal-500 focus:outline-none"
                />
              </div>

              {/* Additional Notes */}
              <div>
                <label className="block font-semibold text-gray-800 mb-1">
                  Preparation Instructions or Notes
                </label>
                <input
                  type="text"
                  placeholder="e.g. Overnight fasting required; patient advised."
                  value={requestNotes}
                  onChange={(e) => setRequestNotes(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 p-2 text-xs focus:border-teal-500 focus:outline-none"
                />
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
                >
                  {creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Submit Diagnostic Order
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: SCHEDULE SLOT */}
      {isScheduleModalOpen && targetReqForAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-gray-900">Schedule Diagnostic Slot</h3>
                <p className="text-xs text-gray-500">{targetReqForAction.service_name}</p>
              </div>
              <button
                onClick={() => setIsScheduleModalOpen(false)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {scheduleError && (
              <div className="rounded-lg bg-red-50 p-3 text-xs text-red-700 border border-red-200">
                {scheduleError}
              </div>
            )}

            <form onSubmit={handleScheduleSubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-gray-800 mb-1">
                  Appointment Date & Time *
                </label>
                <input
                  type="text"
                  placeholder="e.g. Wednesday 10th Dec, 11:00 AM"
                  value={scheduleDate}
                  onChange={(e) => setScheduleDate(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 p-2 text-xs focus:border-teal-500 focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold text-gray-800 mb-1">
                  Slot Details / Instructions
                </label>
                <textarea
                  rows={2}
                  placeholder="e.g. Room 4, Ultrasound suite. Patient instructed to drink 500ml water 1 hr prior."
                  value={scheduleNotes}
                  onChange={(e) => setScheduleNotes(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 p-2 text-xs focus:border-teal-500 focus:outline-none"
                />
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsScheduleModalOpen(false)}
                  className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={scheduling}
                  className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {scheduling && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Confirm Schedule
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: RECORD OBSERVATIONAL FINDINGS */}
      {isResultModalOpen && targetReqForAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-gray-900">Record Diagnostic Findings</h3>
                <p className="text-xs text-gray-500">
                  {targetReqForAction.service_name} • Patient: {targetReqForAction.patient?.name}
                </p>
              </div>
              <button
                onClick={() => setIsResultModalOpen(false)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Strict Non-AI Observational Banner */}
            <div className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900 border border-amber-200">
              <span className="font-semibold">Healthcare Data Notice:</span> Record only direct observational findings
              and lab values from verified clinical testing. Do not input automated AI diagnoses or prescribing advice.
            </div>

            {resultError && (
              <div className="rounded-lg bg-red-50 p-3 text-xs text-red-700 border border-red-200">
                {resultError}
              </div>
            )}

            <form onSubmit={handleResultSubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-gray-800 mb-1">
                  Observational Findings & Report Summary *
                </label>
                <textarea
                  rows={4}
                  placeholder="e.g. Gallbladder distended with multiple acoustic shadowing calculi. Gallbladder wall thickness 2.5 mm. Common bile duct normal caliber (4 mm)."
                  value={resultSummary}
                  onChange={(e) => setResultSummary(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 p-2 text-xs focus:border-teal-500 focus:outline-none"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-gray-800 mb-1">
                    Performing Lab / Technician *
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Rad-Tech S. Verma (Radiology Dept)"
                    value={performingTech}
                    onChange={(e) => setPerformingTech(e.target.value)}
                    className="w-full rounded-lg border border-gray-300 p-2 text-xs focus:border-teal-500 focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="block font-semibold text-gray-800 mb-1">
                    Document Reference ID (Synthetic)
                  </label>
                  <input
                    type="text"
                    value={docRefId}
                    onChange={(e) => setDocRefId(e.target.value)}
                    className="w-full rounded-lg border border-gray-300 p-2 text-xs font-mono focus:border-teal-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-gray-800 mb-1">
                  Technical Operational Notes
                </label>
                <input
                  type="text"
                  placeholder="e.g. Quality of imaging adequate; no artifacts."
                  value={resultNotes}
                  onChange={(e) => setResultNotes(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 p-2 text-xs focus:border-teal-500 focus:outline-none"
                />
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsResultModalOpen(false)}
                  className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={recordingResult}
                  className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {recordingResult && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save Findings & Mark Completed
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: REPORT AVAILABILITY */}
      {isUpdateAvailModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-gray-900">Publish Facility Availability</h3>
                <p className="text-xs text-gray-500">Self-reported operational status with provenance</p>
              </div>
              <button
                onClick={() => setIsUpdateAvailModalOpen(false)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {availError && (
              <div className="rounded-lg bg-red-50 p-3 text-xs text-red-700 border border-red-200">
                {availError}
              </div>
            )}

            <form onSubmit={handleUpdateAvailabilitySubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-gray-800 mb-1">Facility *</label>
                <select
                  value={availFacilityId}
                  onChange={(e) => setAvailFacilityId(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 p-2 text-xs focus:border-teal-500 focus:outline-none"
                  required
                >
                  {facilities.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-gray-800 mb-1">Service / Modality *</label>
                <select
                  value={availServiceCode}
                  onChange={(e) => setAvailServiceCode(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 p-2 text-xs focus:border-teal-500 focus:outline-none"
                  required
                >
                  <option value="USG_ABDOMEN">Ultrasound Abdomen & Pelvis (USG_ABDOMEN)</option>
                  <option value="CHEST_XRAY">Digital Chest Radiography (CHEST_XRAY)</option>
                  <option value="CBC">Complete Blood Count (CBC)</option>
                  <option value="ECG_12LEAD">12-Lead Electrocardiogram (ECG_12LEAD)</option>
                  <option value="SPUTUM_AFB">Sputum AFB Smear & Truenat (SPUTUM_AFB)</option>
                  <option value="RFP_KFT">Renal Function Panel (RFP_KFT)</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-gray-800 mb-1">Operational Status *</label>
                <select
                  value={availStatus}
                  onChange={(e) => setAvailStatus(e.target.value as AvailabilityStatus)}
                  className="w-full rounded-lg border border-gray-300 p-2 text-xs focus:border-teal-500 focus:outline-none"
                >
                  <option value="operational">Operational (Normal Capacity)</option>
                  <option value="limited_capacity">Limited Capacity</option>
                  <option value="unavailable">Unavailable</option>
                  <option value="maintenance">Under Maintenance</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-gray-800 mb-1">Reported By *</label>
                <input
                  type="text"
                  placeholder="e.g. Dr. V. Rao (Lead Radiologist)"
                  value={availReportedBy}
                  onChange={(e) => setAvailReportedBy(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 p-2 text-xs focus:border-teal-500 focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold text-gray-800 mb-1">
                  Operational Limitations / Schedule Notes
                </label>
                <textarea
                  rows={2}
                  placeholder="e.g. Morning ultrasound queue limited to 15 cases; emergency cases prioritized."
                  value={availNotes}
                  onChange={(e) => setAvailNotes(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 p-2 text-xs focus:border-teal-500 focus:outline-none"
                />
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsUpdateAvailModalOpen(false)}
                  className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingAvail}
                  className="flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
                >
                  {submittingAvail && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Publish Status Report
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
