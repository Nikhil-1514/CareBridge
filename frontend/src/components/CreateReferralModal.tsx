import { useState, useEffect } from 'react'
import {
  X,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Send,
  Save,
  CloudOff,
  FileEdit,
} from 'lucide-react'
import {
  getPatients,
  getFacilities,
  createReferral,
  generateEventId,
  ApiError,
} from '../api/client'
import {
  queueReferralForSync,
  saveReferralDraft,
  deleteReferralDraft,
  cacheReferenceData,
  getCachedPatients,
  getCachedFacilities,
} from '../sync/syncManager'
import type { LocalReferralDraft } from '../db/careBridgeDb'
import type { Patient, Facility, ReferralPriority, Referral } from '../api/types'

interface CreateReferralModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: (newReferral?: Referral) => void
  preselectedPatientId?: string
  initialDraft?: LocalReferralDraft | null
}

export default function CreateReferralModal({
  isOpen,
  onClose,
  onSuccess,
  preselectedPatientId,
  initialDraft,
}: CreateReferralModalProps) {
  const [patients, setPatients] = useState<Patient[]>([])
  const [facilities, setFacilities] = useState<Facility[]>([])
  const [loadingData, setLoadingData] = useState(false)
  const [dataError, setDataError] = useState<string | null>(null)
  const [usingCache, setUsingCache] = useState(false)

  // Form state
  const [draftId, setDraftId] = useState<string | undefined>(initialDraft?.id)
  const [patientId, setPatientId] = useState(initialDraft?.patient_id || '')
  const [sourceFacilityId, setSourceFacilityId] = useState(initialDraft?.source_facility_id || '')
  const [destinationFacilityId, setDestinationFacilityId] = useState(
    initialDraft?.destination_facility_id || ''
  )
  const [priority, setPriority] = useState<ReferralPriority>(initialDraft?.priority || 'routine')
  const [reason, setReason] = useState(initialDraft?.reason || '')

  // Submission state
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null)
  const [draftSavedMessage, setDraftSavedMessage] = useState<string | null>(null)

  // Initialize or reset when modal opens or draft changes
  useEffect(() => {
    if (initialDraft) {
      setDraftId(initialDraft.id)
      setPatientId(initialDraft.patient_id)
      setSourceFacilityId(initialDraft.source_facility_id)
      setDestinationFacilityId(initialDraft.destination_facility_id)
      setPriority(initialDraft.priority)
      setReason(initialDraft.reason)
    }
  }, [initialDraft])

  // Load patients and facilities when modal opens (with offline cache fallback)
  useEffect(() => {
    if (!isOpen) return

    let cancelled = false
    setLoadingData(true)
    setDataError(null)
    setSubmitError(null)
    setSubmitSuccess(null)
    setDraftSavedMessage(null)
    setUsingCache(false)

    const fetchOptions = async () => {
      try {
        const [pts, facs] = await Promise.all([getPatients(), getFacilities()])
        if (cancelled) return
        setPatients(pts)
        setFacilities(facs)
        await cacheReferenceData(pts, facs)

        // Set defaults if empty
        if (!initialDraft) {
          if (preselectedPatientId) {
            setPatientId(preselectedPatientId)
          } else if (pts.length > 0 && !patientId) {
            setPatientId(pts[0].id)
          }

          if (facs.length >= 2) {
            if (!sourceFacilityId) setSourceFacilityId(facs[0].id)
            if (!destinationFacilityId) setDestinationFacilityId(facs[2]?.id || facs[1].id)
          }
        }
      } catch (err) {
        // Fallback to locally cached synthetic directory in Dexie
        const [cachedPts, cachedFacs] = await Promise.all([
          getCachedPatients(),
          getCachedFacilities(),
        ])
        if (cancelled) return

        if (cachedPts.length > 0 && cachedFacs.length > 0) {
          setPatients(cachedPts)
          setFacilities(cachedFacs)
          setUsingCache(true)

          if (!initialDraft) {
            if (preselectedPatientId) {
              setPatientId(preselectedPatientId)
            } else if (cachedPts.length > 0 && !patientId) {
              setPatientId(cachedPts[0].id)
            }

            if (cachedFacs.length >= 2) {
              if (!sourceFacilityId) setSourceFacilityId(cachedFacs[0].id)
              if (!destinationFacilityId) setDestinationFacilityId(cachedFacs[2]?.id || cachedFacs[1].id)
            }
          }
        } else {
          setDataError(
            err instanceof Error ? err.message : 'Failed to load synthetic directory records'
          )
        }
      } finally {
        if (!cancelled) setLoadingData(false)
      }
    }

    fetchOptions()

    return () => {
      cancelled = true
    }
  }, [isOpen, preselectedPatientId, initialDraft])

  if (!isOpen) return null

  // Validation
  const isSameFacility =
    Boolean(sourceFacilityId) &&
    Boolean(destinationFacilityId) &&
    sourceFacilityId === destinationFacilityId

  const isFormValid =
    Boolean(patientId) &&
    Boolean(sourceFacilityId) &&
    Boolean(destinationFacilityId) &&
    !isSameFacility &&
    reason.trim().length >= 5

  const selectedPatient = patients.find((p) => p.id === patientId || p.synthetic_id === patientId)
  const sourceFacility = facilities.find((f) => f.id === sourceFacilityId)
  const destFacility = facilities.find((f) => f.id === destinationFacilityId)

  // Save as Local Draft
  const handleSaveDraft = async () => {
    if (!reason.trim() && !patientId) {
      setSubmitError('Enter at least a patient or clinical note before saving as draft.')
      return
    }

    try {
      const saved = await saveReferralDraft({
        id: draftId,
        patient_id: patientId,
        patient_name: selectedPatient?.name || 'Unspecified Patient',
        source_facility_id: sourceFacilityId,
        destination_facility_id: destinationFacilityId,
        reason: reason.trim(),
        priority,
      })
      setDraftId(saved.id)
      setDraftSavedMessage('Draft saved locally in IndexedDB.')
      setTimeout(() => setDraftSavedMessage(null), 3000)
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to save draft.')
    }
  }

  // Submit Referral (Offline-Aware)
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!isFormValid || submitting) return

    setSubmitting(true)
    setSubmitError(null)

    const clientRefId = draftId || generateEventId()
    const clientEventId = generateEventId()
    const deviceTimestamp = new Date().toISOString()

    const payload = {
      id: clientRefId,
      patient_id: patientId,
      source_facility_id: sourceFacilityId,
      destination_facility_id: destinationFacilityId,
      reason: reason.trim(),
      priority,
      event_id: clientEventId,
      device_timestamp: deviceTimestamp,
    }

    const metadata = {
      patientName: selectedPatient?.name || 'Patient Record',
      patientSyntheticId: selectedPatient?.synthetic_id,
      sourceFacilityName: sourceFacility?.name || 'Source Facility',
      destFacilityName: destFacility?.name || 'Destination Facility',
    }

    const isDeviceOnline = typeof navigator !== 'undefined' ? navigator.onLine : true

    if (!isDeviceOnline) {
      // 1. Fully offline: save directly to local sync queue
      try {
        await queueReferralForSync(payload, metadata)
        if (draftId) {
          await deleteReferralDraft(draftId)
        }
        setSubmitSuccess('Offline: Referral saved to local sync queue. Will sync automatically upon reconnection.')
        setTimeout(() => {
          onSuccess()
          onClose()
        }, 1200)
      } catch (err) {
        setSubmitError(err instanceof Error ? err.message : 'Failed to save referral locally.')
      } finally {
        setSubmitting(false)
      }
      return
    }

    // 2. Online: Try direct transmission with automatic offline fallback
    try {
      const created = await createReferral(payload)
      if (draftId) {
        await deleteReferralDraft(draftId)
      }
      setSubmitSuccess('Referral transmitted and confirmed by server.')
      setTimeout(() => {
        onSuccess(created)
        onClose()
      }, 700)
    } catch (err: unknown) {
      // If validation error from backend (400, 404, 422), do not queue corrupt data silently
      if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
        setSubmitError(err.detail)
        setSubmitting(false)
        return
      }

      // If network failure (server down, timeout, fetch throw), queue locally!
      try {
        await queueReferralForSync(payload, metadata)
        if (draftId) {
          await deleteReferralDraft(draftId)
        }
        setSubmitSuccess('Server unreachable. Referral safely captured in local offline queue.')
        setTimeout(() => {
          onSuccess()
          onClose()
        }, 1200)
      } catch (localErr) {
        setSubmitError(localErr instanceof Error ? localErr.message : 'Network failure and local save failed.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/50 p-4 backdrop-blur-xs">
      <div className="relative w-full max-w-xl rounded-xl border border-gray-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-gray-900">Initiate Clinical Referral</h2>
              {usingCache && (
                <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800 border border-amber-200">
                  <CloudOff className="h-3 w-3" />
                  Cached Directory
                </span>
              )}
            </div>
            <p className="text-xs text-gray-500">
              Offline-supported referral capture with Dexie local persistence & safe sync
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Loading / Data error */}
        {loadingData ? (
          <div className="flex flex-col items-center justify-center py-12">
            <Loader2 className="h-7 w-7 animate-spin text-teal-600" />
            <p className="mt-2 text-xs text-gray-500">Loading synthetic patient & facility directory...</p>
          </div>
        ) : dataError ? (
          <div className="p-6">
            <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-700">
              <AlertCircle className="h-5 w-5 shrink-0" />
              <span>{dataError}</span>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
            {/* Feedback Banners */}
            {submitSuccess && (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>{submitSuccess}</span>
              </div>
            )}

            {draftSavedMessage && (
              <div className="flex items-center gap-2 rounded-lg border border-teal-200 bg-teal-50 p-3 text-xs text-teal-800">
                <FileEdit className="h-4 w-4 text-teal-600 shrink-0" />
                <span>{draftSavedMessage}</span>
              </div>
            )}

            {submitError && (
              <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />
                <span>{submitError}</span>
              </div>
            )}

            {/* Patient Selection */}
            <div>
              <label htmlFor="patient-select" className="block text-xs font-semibold text-gray-700">
                Patient (Synthetic Record) <span className="text-red-500">*</span>
              </label>
              <select
                id="patient-select"
                value={patientId}
                onChange={(e) => setPatientId(e.target.value)}
                className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 focus:outline-hidden"
                required
              >
                <option value="">Select a synthetic patient...</option>
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.synthetic_id} – {p.name} ({p.age}y, {p.sex}) – {p.village || 'Unknown Village'}
                  </option>
                ))}
              </select>
            </div>

            {/* Facility Selection */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="source-facility" className="block text-xs font-semibold text-gray-700">
                  Source Facility (Origin) <span className="text-red-500">*</span>
                </label>
                <select
                  id="source-facility"
                  value={sourceFacilityId}
                  onChange={(e) => setSourceFacilityId(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs text-gray-900 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 focus:outline-hidden"
                  required
                >
                  <option value="">Select origin facility...</option>
                  {facilities.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} ({f.facility_type})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="dest-facility" className="block text-xs font-semibold text-gray-700">
                  Receiving Facility (Destination) <span className="text-red-500">*</span>
                </label>
                <select
                  id="dest-facility"
                  value={destinationFacilityId}
                  onChange={(e) => setDestinationFacilityId(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs text-gray-900 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 focus:outline-hidden"
                  required
                >
                  <option value="">Select target facility...</option>
                  {facilities.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} ({f.facility_type})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {isSameFacility && (
              <p className="text-xs text-red-600 font-medium">
                Origin and destination facilities cannot be identical.
              </p>
            )}

            {/* Priority */}
            <div>
              <label className="block text-xs font-semibold text-gray-700">Referral Priority *</label>
              <div className="mt-1.5 grid grid-cols-3 gap-3">
                {(['routine', 'urgent', 'emergency'] as ReferralPriority[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPriority(p)}
                    className={`flex items-center justify-center rounded-lg border px-3 py-2 text-xs font-semibold uppercase tracking-wider transition-colors ${
                      priority === p
                        ? p === 'emergency'
                          ? 'border-red-500 bg-red-50 text-red-700'
                          : p === 'urgent'
                          ? 'border-amber-500 bg-amber-50 text-amber-800'
                          : 'border-emerald-500 bg-emerald-50 text-emerald-800'
                        : 'border-gray-200 bg-gray-50 text-gray-600 hover:bg-gray-100'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>

            {/* Reason for Referral */}
            <div>
              <label htmlFor="reason" className="block text-xs font-semibold text-gray-700">
                Clinical Reason & Handoff Summary <span className="text-red-500">*</span>
              </label>
              <textarea
                id="reason"
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Describe patient condition, reason for referral, and investigations requested..."
                className="mt-1 block w-full rounded-lg border border-gray-300 p-2.5 text-xs text-gray-900 placeholder-gray-400 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 focus:outline-hidden"
                required
              />
              <p className="mt-1 text-[11px] text-gray-400">
                Minimum 5 characters. Idempotent client event UUID generated automatically.
              </p>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-between border-t border-gray-100 pt-4">
              <button
                type="button"
                onClick={handleSaveDraft}
                disabled={submitting}
                className="flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50"
              >
                <Save className="h-3.5 w-3.5 text-gray-500" />
                <span>Save Draft</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={submitting}
                  className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!isFormValid || submitting}
                  className="flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-teal-700 disabled:cursor-not-allowed disabled:bg-gray-300"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Saving / Syncing...</span>
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4" />
                      <span>Create Referral</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
