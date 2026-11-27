import { useState, useEffect } from 'react'
import {
  Stethoscope,
  Search,
  AlertCircle,
  CheckCircle2,
  Loader2,
  History,
  Send,
  RefreshCw,
  MessageSquare,
  FileCheck2,
} from 'lucide-react'
import {
  getSpecialistQueue,
  getSpecialistReviewContext,
  getSpecialistResponses,
  getReferralTimeline,
  getFacilities,
  submitSpecialistResponse,
  generateEventId,
  ApiError,
} from '../api/client'
import type {
  Referral,
  SpecialistResponse,
  SpecialistResponseType,
  ReferralEvent,
  Facility,
} from '../api/types'

const responseTypeConfig: Record<
  SpecialistResponseType,
  { label: string; desc: string; badge: string; border: string; bg: string }
> = {
  guidance: {
    label: 'Reviewed with Guidance',
    desc: 'Provide clinical guidance and conservative management advice to frontline facility',
    badge: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    border: 'border-emerald-500',
    bg: 'bg-emerald-50/50',
  },
  clarification_needed: {
    label: 'Additional Information Required',
    desc: 'Request specific clinical clarification, missing lab/imaging reports from frontline team',
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
    border: 'border-amber-500',
    bg: 'bg-amber-50/50',
  },
  in_person_recommended: {
    label: 'In-Person Evaluation Recommended',
    desc: 'Recommend face-to-face specialist assessment, procedural workup, or admission',
    badge: 'bg-blue-50 text-blue-800 border-blue-200',
    border: 'border-blue-500',
    bg: 'bg-blue-50/50',
  },
  redirected: {
    label: 'Recommend Facility Redirection',
    desc: 'Recommend redirection to tertiary facility with specific subspecialty capabilities',
    badge: 'bg-purple-50 text-purple-800 border-purple-200',
    border: 'border-purple-500',
    bg: 'bg-purple-50/50',
  },
  unable_to_review: {
    label: 'Unable to Review',
    desc: 'Cannot review due to incomplete baseline records or operational equipment limitations',
    badge: 'bg-gray-100 text-gray-800 border-gray-300',
    border: 'border-gray-500',
    bg: 'bg-gray-50',
  },
}

export default function SpecialistWorkspace() {
  const [queue, setQueue] = useState<Referral[]>([])
  const [facilities, setFacilities] = useState<Facility[]>([])
  const [loadingQueue, setLoadingQueue] = useState(true)
  const [queueError, setQueueError] = useState<string | null>(null)

  // Filters
  const [queueTab, setQueueTab] = useState<'active' | 'feedback_received' | 'all'>('active')
  const [searchQuery, setSearchQuery] = useState('')

  // Selected Referral & Context
  const [selectedRefId, setSelectedRefId] = useState<string | null>(null)
  const [selectedRef, setSelectedRef] = useState<Referral | null>(null)
  const [loadingContext, setLoadingContext] = useState(false)
  const [contextError, setContextError] = useState<string | null>(null)

  // Review History & Timeline
  const [responses, setResponses] = useState<SpecialistResponse[]>([])
  const [timelineEvents, setTimelineEvents] = useState<ReferralEvent[]>([])
  const [activeTab, setActiveTab] = useState<'form' | 'history'>('form')

  // Form State
  const [responseType, setResponseType] = useState<SpecialistResponseType>('guidance')
  const [guidanceContent, setGuidanceContent] = useState('')
  const [recommendations, setRecommendations] = useState('')
  const [clarificationQuestions, setClarificationQuestions] = useState('')
  const [inPersonUrgency, setInPersonUrgency] = useState('within_48h')
  const [redirectFacilityId, setRedirectFacilityId] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)

  // Load Specialist Queue
  const loadQueue = async () => {
    setLoadingQueue(true)
    setQueueError(null)
    try {
      const [qData, facs] = await Promise.all([
        getSpecialistQueue({ filter_status: queueTab }),
        getFacilities(),
      ])
      setQueue(qData)
      setFacilities(facs)
      if (facs.length > 0 && !redirectFacilityId) {
        setRedirectFacilityId(facs[facs.length - 1].id)
      }
      // If none selected, auto-select first in queue
      if (!selectedRefId && qData.length > 0) {
        setSelectedRefId(qData[0].id)
      }
    } catch (err: unknown) {
      setQueueError(err instanceof Error ? err.message : 'Failed to retrieve specialist review queue')
    } finally {
      setLoadingQueue(false)
    }
  }

  useEffect(() => {
    loadQueue()
  }, [queueTab])

  // Load Review Context whenever selectedRefId changes
  useEffect(() => {
    if (!selectedRefId) {
      setSelectedRef(null)
      setResponses([])
      setTimelineEvents([])
      return
    }

    let cancelled = false
    setLoadingContext(true)
    setContextError(null)
    setSubmitSuccess(null)
    setSubmitError(null)

    Promise.all([
      getSpecialistReviewContext(selectedRefId),
      getSpecialistResponses(selectedRefId),
      getReferralTimeline(selectedRefId),
    ])
      .then(([refData, respData, timelineData]) => {
        if (cancelled) return
        setSelectedRef(refData)
        setResponses(respData)
        setTimelineEvents(timelineData)

        // Reset response form
        setGuidanceContent('')
        setRecommendations('')
        setClarificationQuestions('')
        setResponseType('guidance')
      })
      .catch((err) => {
        if (cancelled) return
        setContextError(err instanceof Error ? err.message : 'Failed to load referral review context')
      })
      .finally(() => {
        if (!cancelled) setLoadingContext(false)
      })

    return () => {
      cancelled = true
    }
  }, [selectedRefId])

  // Handle Submission
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedRefId || submitting) return

    if (!guidanceContent.trim() || guidanceContent.trim().length < 5) {
      setSubmitError('Please provide clinical guidance/findings (minimum 5 characters).')
      return
    }

    if (responseType === 'clarification_needed' && !clarificationQuestions.trim()) {
      setSubmitError('Please specify the clarification questions required from the frontline team.')
      return
    }

    setSubmitting(true)
    setSubmitSuccess(null)
    setSubmitError(null)

    try {
      await submitSpecialistResponse(selectedRefId, {
        response_type: responseType,
        content: guidanceContent.trim(),
        recommendations: recommendations.trim() || undefined,
        clarification_questions:
          responseType === 'clarification_needed' ? clarificationQuestions.trim() : undefined,
        in_person_urgency:
          responseType === 'in_person_recommended' ? inPersonUrgency : undefined,
        redirect_facility_id:
          responseType === 'redirected' ? redirectFacilityId : undefined,
        specialist_name: 'Dr. A. Sharma (Specialist Consultant)',
        specialty: 'Internal Medicine / Consultant Review',
        specialist_id: 'SPEC-DH-01',
        event_id: generateEventId(),
      })

      setSubmitSuccess('Specialist feedback successfully recorded and appended to referral audit trail.')
      setGuidanceContent('')
      setRecommendations('')
      setClarificationQuestions('')

      // Refresh responses, timeline and queue
      const [updatedRef, updatedResps, updatedTimeline] = await Promise.all([
        getSpecialistReviewContext(selectedRefId),
        getSpecialistResponses(selectedRefId),
        getReferralTimeline(selectedRefId),
      ])
      setSelectedRef(updatedRef)
      setResponses(updatedResps)
      setTimelineEvents(updatedTimeline)
      await loadQueue()
    } catch (err: unknown) {
      setSubmitError(err instanceof ApiError ? err.detail : 'Failed to submit specialist review')
    } finally {
      setSubmitting(false)
    }
  }

  // Filter queue by search
  const filteredQueue = queue.filter((r) => {
    const q = searchQuery.toLowerCase().trim()
    if (!q) return true
    return (
      r.reason.toLowerCase().includes(q) ||
      (r.patient && r.patient.name.toLowerCase().includes(q)) ||
      (r.patient && r.patient.synthetic_id.toLowerCase().includes(q))
    )
  })

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {/* Consultant Identity & Safety Banner */}
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-teal-200 bg-gradient-to-r from-teal-50 via-teal-50/70 to-emerald-50/60 p-4 text-xs shadow-xs sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-teal-600 text-white shadow-xs">
            <Stethoscope className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-gray-900 text-sm">
                Dr. A. Sharma, MD
              </span>
              <span className="rounded bg-teal-100 px-2 py-0.5 text-[10px] font-semibold text-teal-800 uppercase">
                Simulated Specialist
              </span>
            </div>
            <p className="text-[11px] text-gray-600">
              Consultant Physician · District Hospital Lakhimpur (Specialist Review Tier)
            </p>
          </div>
        </div>
        <div className="rounded-md border border-amber-200 bg-amber-50/80 px-3 py-1.5 text-right">
          <span className="block text-[10px] font-bold text-amber-900 uppercase tracking-wide">
            Demonstration Mode Only
          </span>
          <span className="text-[10px] text-amber-800">
            Clinician-entered guidance · No automated diagnosis or prescribing
          </span>
        </div>
      </div>

      {/* Main Two-Column Workspace Layout */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* ================================================================= */}
        {/* LEFT COLUMN: SPECIALIST REVIEW QUEUE (4 Cols) */}
        {/* ================================================================= */}
        <div className="space-y-3.5 lg:col-span-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500">
              Review Queue ({queue.length})
            </h3>
            <button
              type="button"
              onClick={loadQueue}
              className="flex items-center gap-1 text-[11px] font-medium text-teal-700 hover:text-teal-900"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Refresh</span>
            </button>
          </div>

          {/* Queue Tab Filters */}
          <div className="flex rounded-lg border border-gray-200 bg-white p-1 text-xs shadow-xs">
            <button
              type="button"
              onClick={() => setQueueTab('active')}
              className={`flex-1 rounded-md py-1.5 font-semibold transition-colors ${
                queueTab === 'active'
                  ? 'bg-teal-600 text-white shadow-xs'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              Awaiting ({queue.filter((r) => r.status === 'awaiting_feedback' || r.status === 'clarification_needed').length})
            </button>
            <button
              type="button"
              onClick={() => setQueueTab('feedback_received')}
              className={`flex-1 rounded-md py-1.5 font-semibold transition-colors ${
                queueTab === 'feedback_received'
                  ? 'bg-teal-600 text-white shadow-xs'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              Reviewed
            </button>
            <button
              type="button"
              onClick={() => setQueueTab('all')}
              className={`flex-1 rounded-md py-1.5 font-semibold transition-colors ${
                queueTab === 'all'
                  ? 'bg-teal-600 text-white shadow-xs'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              All
            </button>
          </div>

          {/* Search Queue */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter queue by patient or reason..."
              className="w-full rounded-lg border border-gray-300 bg-white py-1.5 pl-8.5 pr-3 text-xs placeholder-gray-400 focus:border-teal-500 focus:outline-hidden"
            />
          </div>

          {/* Queue List */}
          {loadingQueue ? (
            <div className="flex min-h-[300px] flex-col items-center justify-center rounded-xl border border-gray-200 bg-white p-8">
              <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
              <p className="mt-2 text-xs text-gray-500">Loading specialist queue...</p>
            </div>
          ) : queueError ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">
              <AlertCircle className="h-4 w-4 text-red-600" />
              <p className="mt-1 font-semibold">{queueError}</p>
            </div>
          ) : filteredQueue.length === 0 ? (
            <div className="rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center text-xs text-gray-400">
              No referrals in this queue tab.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[620px] overflow-y-auto pr-1">
              {filteredQueue.map((r) => {
                const isSelected = selectedRefId === r.id
                return (
                  <div
                    key={r.id}
                    onClick={() => setSelectedRefId(r.id)}
                    className={`cursor-pointer rounded-xl border p-3.5 text-xs transition-all ${
                      isSelected
                        ? 'border-teal-500 bg-teal-50/70 shadow-xs ring-1 ring-teal-500'
                        : 'border-gray-200 bg-white hover:border-gray-300 hover:shadow-xs'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-gray-900 truncate max-w-[170px]">
                        {r.patient?.name || 'Patient'}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase border ${
                          r.priority === 'emergency'
                            ? 'bg-red-50 text-red-700 border-red-200'
                            : r.priority === 'urgent'
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}
                      >
                        {r.priority}
                      </span>
                    </div>

                    <p className="mt-0.5 text-[10px] font-mono text-teal-800">
                      {r.patient?.synthetic_id} · {r.patient?.age}y · {r.patient?.village}
                    </p>

                    <p className="mt-1.5 text-xs text-gray-700 line-clamp-2 leading-relaxed">
                      {r.reason}
                    </p>

                    <div className="mt-2.5 flex items-center justify-between border-t border-gray-100 pt-2 text-[10px] text-gray-500">
                      <span className="truncate max-w-[150px]">
                        From: {r.source_facility?.name}
                      </span>
                      <span className="font-semibold text-teal-700 uppercase">
                        {r.status.replace('_', ' ')}
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* ================================================================= */}
        {/* RIGHT COLUMN: REVIEW CONTEXT & FEEDBACK WORKSPACE (8 Cols) */}
        {/* ================================================================= */}
        <div className="space-y-4 lg:col-span-8">
          {!selectedRefId ? (
            <div className="flex min-h-[450px] flex-col items-center justify-center rounded-xl border border-dashed border-gray-300 bg-white p-12 text-center text-xs text-gray-400">
              <Stethoscope className="h-10 w-10 text-gray-300" />
              <h4 className="mt-2 text-sm font-semibold text-gray-700">No Referral Selected</h4>
              <p className="mt-1 max-w-sm text-gray-400">
                Select a patient referral from the review queue on the left to inspect clinical history and provide feedback.
              </p>
            </div>
          ) : loadingContext ? (
            <div className="flex min-h-[450px] flex-col items-center justify-center rounded-xl border border-gray-200 bg-white p-12 text-center">
              <Loader2 className="h-8 w-8 animate-spin text-teal-600" />
              <p className="mt-2 text-xs font-medium text-gray-500">Loading clinical review context...</p>
            </div>
          ) : contextError ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-xs text-red-800">
              <AlertCircle className="h-5 w-5 text-red-600" />
              <p className="mt-2 font-semibold">Error Loading Context: {contextError}</p>
            </div>
          ) : selectedRef ? (
            <div className="space-y-4">
              {/* Patient & Referral Clinical Header Card */}
              <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-xs">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-md bg-teal-100 px-2 py-0.5 font-mono text-xs font-bold text-teal-800">
                        {selectedRef.patient?.synthetic_id}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase border ${
                          selectedRef.priority === 'emergency'
                            ? 'bg-red-50 text-red-700 border-red-200'
                            : selectedRef.priority === 'urgent'
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}
                      >
                        {selectedRef.priority} Priority
                      </span>
                      <span className="rounded-md bg-gray-100 px-2 py-0.5 text-[10px] font-semibold text-gray-700 uppercase">
                        Status: {selectedRef.status.replace('_', ' ')}
                      </span>
                    </div>

                    <h2 className="mt-2 text-base font-bold text-gray-900">
                      {selectedRef.patient?.name}
                    </h2>
                    <p className="text-xs text-gray-500">
                      {selectedRef.patient?.age} years old · {selectedRef.patient?.sex} · Village:{' '}
                      <strong>{selectedRef.patient?.village}</strong>
                    </p>
                  </div>

                  {/* Transfer Route */}
                  <div className="rounded-lg bg-gray-50 p-3 text-right text-xs">
                    <span className="block text-[10px] uppercase font-bold text-gray-400">
                      Referral Corridor
                    </span>
                    <span className="font-medium text-gray-700">
                      {selectedRef.source_facility?.name}
                    </span>
                    <span className="mx-1 text-gray-400">→</span>
                    <span className="font-bold text-teal-900">
                      {selectedRef.destination_facility?.name}
                    </span>
                    {selectedRef.attendance_status && (
                      <span className="mt-1 block text-[10px] text-emerald-700 font-semibold">
                        ✓ Patient Attendance Verified ({selectedRef.attendance_status})
                      </span>
                    )}
                  </div>
                </div>

                {/* Primary Reason & Preliminary Clinical Context */}
                <div className="mt-4 grid grid-cols-1 gap-3 rounded-lg bg-gray-50/70 p-3.5 sm:grid-cols-2 text-xs">
                  <div>
                    <span className="block text-[10px] font-semibold uppercase tracking-wider text-gray-400">
                      Referring Clinician Reason & Question
                    </span>
                    <p className="mt-1 font-semibold text-gray-900 leading-relaxed">
                      {selectedRef.reason}
                    </p>
                  </div>
                  <div>
                    <span className="block text-[10px] font-semibold uppercase tracking-wider text-gray-400">
                      Initial Clinical Notes
                    </span>
                    <p className="mt-1 text-gray-700 leading-relaxed">
                      {selectedRef.patient?.clinical_notes || 'No baseline notes recorded.'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Workspace Action Tabs */}
              <div className="flex border-b border-gray-200 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setActiveTab('form')}
                  className={`flex items-center gap-1.5 border-b-2 px-4 py-2.5 transition-colors ${
                    activeTab === 'form'
                      ? 'border-teal-600 text-teal-700'
                      : 'border-transparent text-gray-500 hover:text-gray-800'
                  }`}
                >
                  <MessageSquare className="h-4 w-4" />
                  <span>Provide Clinical Review & Recommendations</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('history')}
                  className={`flex items-center gap-1.5 border-b-2 px-4 py-2.5 transition-colors ${
                    activeTab === 'history'
                      ? 'border-teal-600 text-teal-700'
                      : 'border-transparent text-gray-500 hover:text-gray-800'
                  }`}
                >
                  <History className="h-4 w-4" />
                  <span>Response History & Audit Log ({responses.length})</span>
                </button>
              </div>

              {/* TAB 1: FORM VIEW */}
              {activeTab === 'form' && (
                <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-xs">
                  {/* Feedback Banners */}
                  {submitSuccess && (
                    <div className="mb-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                      <span>{submitSuccess}</span>
                    </div>
                  )}
                  {submitError && (
                    <div className="mb-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                      <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />
                      <span>{submitError}</span>
                    </div>
                  )}

                  <form onSubmit={handleSubmit} className="space-y-4 text-xs">
                    {/* Response Type Selector */}
                    <div>
                      <label className="block font-semibold text-gray-800">
                        Structured Response Outcome <span className="text-red-500">*</span>
                      </label>
                      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {(
                          Object.entries(responseTypeConfig) as [
                            SpecialistResponseType,
                            typeof responseTypeConfig[SpecialistResponseType],
                          ][]
                        ).map(([typeKey, cfg]) => {
                          const isPicked = responseType === typeKey
                          return (
                            <label
                              key={typeKey}
                              className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 transition-colors ${
                                isPicked
                                  ? `${cfg.border} ${cfg.bg}`
                                  : 'border-gray-200 bg-white hover:bg-gray-50'
                              }`}
                            >
                              <input
                                type="radio"
                                name="responseType"
                                value={typeKey}
                                checked={isPicked}
                                onChange={() => setResponseType(typeKey)}
                                className="mt-0.5 text-teal-600 focus:ring-teal-500"
                              />
                              <div>
                                <span className="font-semibold text-gray-900 block text-xs">
                                  {cfg.label}
                                </span>
                                <span className="text-[11px] text-gray-500 leading-snug block mt-0.5">
                                  {cfg.desc}
                                </span>
                              </div>
                            </label>
                          )
                        })}
                      </div>
                    </div>

                    {/* Conditional Nuance: Clarification Questions */}
                    {responseType === 'clarification_needed' && (
                      <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3.5 space-y-1.5">
                        <label className="block font-semibold text-amber-950">
                          Specific Clarification Questions for Frontline Team <span className="text-red-500">*</span>
                        </label>
                        <p className="text-[11px] text-amber-800">
                          Itemize missing clinical findings, imaging views, or medication history required to formulate a complete opinion.
                        </p>
                        <textarea
                          rows={2}
                          value={clarificationQuestions}
                          onChange={(e) => setClarificationQuestions(e.target.value)}
                          placeholder="e.g., 1. Sputum smear AFB result? 2. History of anti-tubercular therapy in family?"
                          className="w-full rounded-md border border-amber-300 bg-white p-2 text-xs placeholder-gray-400 focus:border-amber-500 focus:outline-hidden"
                          required
                        />
                      </div>
                    )}

                    {/* Conditional Nuance: In-Person Urgency */}
                    {responseType === 'in_person_recommended' && (
                      <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-3.5 space-y-1.5">
                        <label className="block font-semibold text-blue-950">
                          Recommended Evaluation Window
                        </label>
                        <select
                          value={inPersonUrgency}
                          onChange={(e) => setInPersonUrgency(e.target.value)}
                          className="w-full rounded-md border border-blue-300 bg-white p-2 text-xs text-gray-900 focus:border-blue-500 focus:outline-hidden"
                        >
                          <option value="within_24h">Urgent In-Person Review (Within 24 Hours)</option>
                          <option value="within_48h">Semi-Urgent In-Person Review (Within 48 Hours)</option>
                          <option value="within_1_week">Subacute In-Person Review (Within 1 Week)</option>
                          <option value="routine_opd">Routine Specialist Outpatient Clinic Slot</option>
                        </select>
                      </div>
                    )}

                    {/* Conditional Nuance: Redirection Target */}
                    {responseType === 'redirected' && (
                      <div className="rounded-lg border border-purple-200 bg-purple-50/50 p-3.5 space-y-1.5">
                        <label className="block font-semibold text-purple-950">
                          Recommended Subspecialty Facility Destination
                        </label>
                        <select
                          value={redirectFacilityId}
                          onChange={(e) => setRedirectFacilityId(e.target.value)}
                          className="w-full rounded-md border border-purple-300 bg-white p-2 text-xs text-gray-900 focus:border-purple-500 focus:outline-hidden"
                        >
                          {facilities
                            .filter((f) => f.id !== selectedRef.destination_facility_id)
                            .map((f) => (
                              <option key={f.id} value={f.id}>
                                {f.name} ({f.facility_type}) — {f.capabilities}
                              </option>
                            ))}
                        </select>
                      </div>
                    )}

                    {/* Clinical Findings / Guidance Content */}
                    <div>
                      <label htmlFor="guidance-content" className="block font-semibold text-gray-800">
                        Clinical Guidance & Review Findings <span className="text-red-500">*</span>
                      </label>
                      <textarea
                        id="guidance-content"
                        rows={3}
                        value={guidanceContent}
                        onChange={(e) => setGuidanceContent(e.target.value)}
                        placeholder="Detail expert specialist review, clinical impression, diagnostic interpretation, and triage feedback..."
                        className="mt-1 block w-full rounded-lg border border-gray-300 p-2.5 text-xs placeholder-gray-400 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 focus:outline-hidden"
                        required
                      />
                    </div>

                    {/* Operational Recommendations */}
                    <div>
                      <label htmlFor="recommendations-content" className="block font-semibold text-gray-800">
                        Operational & Follow-Up Recommendations
                      </label>
                      <textarea
                        id="recommendations-content"
                        rows={2}
                        value={recommendations}
                        onChange={(e) => setRecommendations(e.target.value)}
                        placeholder="Specify actionable recommendations (e.g. repeat labs in 2 weeks, bedside vitals monitoring, patient instructions)..."
                        className="mt-1 block w-full rounded-lg border border-gray-300 p-2.5 text-xs placeholder-gray-400 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 focus:outline-hidden"
                      />
                    </div>

                    {/* Action Bar */}
                    <div className="flex items-center justify-between border-t border-gray-100 pt-3.5">
                      <span className="text-[11px] text-gray-400">
                        Appends immutable event with monotonic server sequence.
                      </span>
                      <button
                        type="submit"
                        disabled={submitting || !guidanceContent.trim()}
                        className="flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-teal-700 disabled:bg-gray-300 transition-colors"
                      >
                        {submitting ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            <span>Submitting Review...</span>
                          </>
                        ) : (
                          <>
                            <Send className="h-4 w-4" />
                            <span>Transmit Specialist Review</span>
                          </>
                        )}
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* TAB 2: RESPONSE HISTORY & TIMELINE VIEW */}
              {activeTab === 'history' && (
                <div className="space-y-4">
                  {/* Previous Specialist Responses */}
                  <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-xs">
                    <h4 className="flex items-center gap-2 font-bold text-gray-900 text-xs border-b border-gray-100 pb-2">
                      <FileCheck2 className="h-4 w-4 text-teal-600" />
                      <span>Recorded Specialist Responses ({responses.length})</span>
                    </h4>

                    {responses.length === 0 ? (
                      <p className="mt-3 text-xs text-gray-400 text-center py-4">
                        No specialist reviews submitted yet for this referral.
                      </p>
                    ) : (
                      <div className="mt-3 space-y-3">
                        {responses.map((resp) => {
                          const cfg = responseTypeConfig[resp.response_type] || {
                            label: resp.response_type,
                            badge: 'bg-gray-100 text-gray-800 border-gray-200',
                          }
                          return (
                            <div
                              key={resp.id}
                              className="rounded-lg border border-gray-200 bg-gray-50/60 p-3.5 text-xs space-y-2"
                            >
                              <div className="flex items-center justify-between">
                                <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold border uppercase ${cfg.badge}`}>
                                  {cfg.label}
                                </span>
                                <span className="text-[10px] text-gray-400">
                                  {resp.created_at ? new Date(resp.created_at).toLocaleString() : 'Logged'}
                                </span>
                              </div>

                              <p className="font-semibold text-gray-900 text-xs">
                                {resp.specialist_name} ({resp.specialty || 'Consultant'})
                              </p>

                              <div className="rounded border border-gray-200 bg-white p-2.5 text-gray-700 leading-relaxed">
                                {resp.content}
                              </div>

                              {resp.clarification_questions && (
                                <div className="rounded border border-amber-200 bg-amber-50/60 p-2 text-[11px] text-amber-900">
                                  <strong>Clarification Requested:</strong> {resp.clarification_questions}
                                </div>
                              )}

                              {resp.recommendations && (
                                <p className="text-[11px] text-teal-800">
                                  <strong>Recommendations:</strong> {resp.recommendations}
                                </p>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>

                  {/* Audit Timeline */}
                  <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-xs">
                    <h4 className="flex items-center gap-2 font-bold text-gray-900 text-xs border-b border-gray-100 pb-2">
                      <History className="h-4 w-4 text-teal-600" />
                      <span>Full Referral Audit Trail ({timelineEvents.length} events)</span>
                    </h4>

                    <div className="mt-3 relative pl-6 border-l-2 border-teal-200 space-y-3">
                      {timelineEvents.map((evt) => (
                        <div key={evt.id} className="relative">
                          <div className="absolute -left-[31px] top-1 h-3.5 w-3.5 rounded-full border-2 border-teal-600 bg-white" />
                          <div className="rounded-lg border border-gray-200 bg-gray-50/40 p-2.5 text-xs">
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-gray-900 text-xs">{evt.event_type}</span>
                              <span className="rounded bg-gray-100 px-1.5 py-0.5 font-mono text-[10px] text-gray-500">
                                Seq #{evt.server_sequence ?? '—'}
                              </span>
                            </div>
                            <p className="mt-1 text-gray-600 text-[11px] leading-relaxed">{evt.description}</p>
                            <span className="mt-1.5 block text-[10px] text-gray-400">
                              {evt.server_timestamp ? new Date(evt.server_timestamp).toLocaleString() : ''}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
