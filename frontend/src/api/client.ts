/**
 * CareBridge API Client
 * Connects frontend to the FastAPI backend.
 */

import type {
  Patient,
  Facility,
  Referral,
  ReferralEvent,
  ReferralCreatePayload,
  AcknowledgePayload,
  AttendancePayload,
  DispositionPayload,
  SpecialistResponse,
  SpecialistResponsePayload,
  DiagnosticCapability,
  DiagnosticAvailabilityReport,
  DiagnosticRequest,
  DiagnosticRequestPayload,
  DiagnosticSchedulePayload,
  DiagnosticResultPayload,
  AvailabilityReportPayload,
  SyncBatchRequest,
  SyncBatchResponse,
  FollowUpTask,
  TaskStats,
  FollowUpTaskCreatePayload,
  FollowUpTaskUpdatePayload,
} from './types'

// Use relative /api through Vite proxy, or fallback to full loopback URL
const API_BASE = import.meta.env.VITE_API_BASE || '/api'

export class ApiError extends Error {
  status: number
  detail: string

  constructor(status: number, detail: string) {
    super(`API Error ${status}: ${detail}`)
    this.name = 'ApiError'
    this.status = status
    this.detail = detail
  }
}

async function request<T>(endpoint: string, options?: RequestInit): Promise<T> {
  const url = `${API_BASE}${endpoint}`
  try {
    const res = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options?.headers || {}),
      },
    })

    if (!res.ok) {
      let detail = `Server responded with ${res.status}`
      try {
        const errorJson = await res.json()
        if (errorJson.detail) {
          detail =
            typeof errorJson.detail === 'string'
              ? errorJson.detail
              : JSON.stringify(errorJson.detail)
        }
      } catch {
        const text = await res.text()
        if (text) detail = text
      }
      throw new ApiError(res.status, detail)
    }

    return (await res.json()) as T
  } catch (err: unknown) {
    if (err instanceof ApiError) {
      throw err
    }
    const message = err instanceof Error ? err.message : 'Network error or backend unreachable'
    throw new ApiError(0, message)
  }
}

// ---------------------------------------------------------------------------
// Patients API
// ---------------------------------------------------------------------------
export async function getPatients(): Promise<Patient[]> {
  return request<Patient[]>('/patients')
}

export async function getPatient(id: string): Promise<Patient> {
  return request<Patient>(`/patients/${encodeURIComponent(id)}`)
}

// ---------------------------------------------------------------------------
// Facilities API
// ---------------------------------------------------------------------------
export async function getFacilities(): Promise<Facility[]> {
  return request<Facility[]>('/facilities')
}

export async function getFacility(id: string): Promise<Facility> {
  return request<Facility>(`/facilities/${encodeURIComponent(id)}`)
}

// ---------------------------------------------------------------------------
// Referrals API
// ---------------------------------------------------------------------------
export async function getReferrals(filters?: {
  status?: string
  priority?: string
  patient_id?: string
  destination_facility_id?: string
}): Promise<Referral[]> {
  const params = new URLSearchParams()
  if (filters?.status) params.append('status', filters.status)
  if (filters?.priority) params.append('priority', filters.priority)
  if (filters?.patient_id) params.append('patient_id', filters.patient_id)
  if (filters?.destination_facility_id)
    params.append('destination_facility_id', filters.destination_facility_id)

  const query = params.toString() ? `?${params.toString()}` : ''
  return request<Referral[]>(`/referrals${query}`)
}

export async function getReferral(id: string): Promise<Referral> {
  return request<Referral>(`/referrals/${encodeURIComponent(id)}`)
}

export async function createReferral(payload: ReferralCreatePayload): Promise<Referral> {
  return request<Referral>('/referrals', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function getReferralTimeline(id: string): Promise<ReferralEvent[]> {
  return request<ReferralEvent[]>(`/referrals/${encodeURIComponent(id)}/timeline`)
}

// ---------------------------------------------------------------------------
// Stage 4: Receiving Facility Workflow API
// ---------------------------------------------------------------------------

export async function acknowledgeReferral(
  id: string,
  payload: AcknowledgePayload
): Promise<Referral> {
  return request<Referral>(`/referrals/${encodeURIComponent(id)}/acknowledge`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function recordAttendance(
  id: string,
  payload: AttendancePayload
): Promise<Referral> {
  return request<Referral>(`/referrals/${encodeURIComponent(id)}/attendance`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function recordDisposition(
  id: string,
  payload: DispositionPayload
): Promise<Referral> {
  return request<Referral>(`/referrals/${encodeURIComponent(id)}/disposition`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

// ---------------------------------------------------------------------------
// Stage 5: Specialist Clinical Feedback Workflow API
// ---------------------------------------------------------------------------

export async function getSpecialistQueue(filters?: {
  filter_status?: string
  priority?: string
  destination_facility_id?: string
}): Promise<Referral[]> {
  const params = new URLSearchParams()
  if (filters?.filter_status) params.append('filter_status', filters.filter_status)
  if (filters?.priority) params.append('priority', filters.priority)
  if (filters?.destination_facility_id)
    params.append('destination_facility_id', filters.destination_facility_id)

  const query = params.toString() ? `?${params.toString()}` : ''
  return request<Referral[]>(`/specialist/queue${query}`)
}

export async function getSpecialistReviewContext(id: string): Promise<Referral> {
  return request<Referral>(`/specialist/referrals/${encodeURIComponent(id)}`)
}

export async function submitSpecialistResponse(
  id: string,
  payload: SpecialistResponsePayload
): Promise<SpecialistResponse> {
  return request<SpecialistResponse>(`/specialist/referrals/${encodeURIComponent(id)}/responses`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function getSpecialistResponses(id: string): Promise<SpecialistResponse[]> {
  return request<SpecialistResponse[]>(`/specialist/referrals/${encodeURIComponent(id)}/responses`)
}

// ---------------------------------------------------------------------------
// Stage 6: Diagnostic Coordination APIs
// ---------------------------------------------------------------------------
export async function getDiagnosticCapabilities(params?: {
  facility_id?: string
  category?: string
}): Promise<DiagnosticCapability[]> {
  const query = new URLSearchParams()
  if (params?.facility_id) query.append('facility_id', params.facility_id)
  if (params?.category) query.append('category', params.category)
  const qs = query.toString() ? `?${query.toString()}` : ''
  return request<DiagnosticCapability[]>(`/diagnostics/capabilities${qs}`)
}

export async function getDiagnosticAvailability(params?: {
  facility_id?: string
  service_code?: string
}): Promise<DiagnosticAvailabilityReport[]> {
  const query = new URLSearchParams()
  if (params?.facility_id) query.append('facility_id', params.facility_id)
  if (params?.service_code) query.append('service_code', params.service_code)
  const qs = query.toString() ? `?${query.toString()}` : ''
  return request<DiagnosticAvailabilityReport[]>(`/diagnostics/availability${qs}`)
}

export async function submitAvailabilityReport(
  payload: AvailabilityReportPayload
): Promise<DiagnosticAvailabilityReport> {
  return request<DiagnosticAvailabilityReport>('/diagnostics/availability', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function getDiagnosticRequests(params?: {
  referral_id?: string
  facility_id?: string
  status?: string
  priority?: string
}): Promise<DiagnosticRequest[]> {
  const query = new URLSearchParams()
  if (params?.referral_id) query.append('referral_id', params.referral_id)
  if (params?.facility_id) query.append('facility_id', params.facility_id)
  if (params?.status) query.append('status', params.status)
  if (params?.priority) query.append('priority', params.priority)
  const qs = query.toString() ? `?${query.toString()}` : ''
  return request<DiagnosticRequest[]>(`/diagnostics/requests${qs}`)
}

export async function getDiagnosticRequest(id: string): Promise<DiagnosticRequest> {
  return request<DiagnosticRequest>(`/diagnostics/requests/${encodeURIComponent(id)}`)
}

export async function createDiagnosticRequest(
  payload: DiagnosticRequestPayload
): Promise<DiagnosticRequest> {
  return request<DiagnosticRequest>('/diagnostics/requests', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function scheduleDiagnosticRequest(
  id: string,
  payload: DiagnosticSchedulePayload
): Promise<DiagnosticRequest> {
  return request<DiagnosticRequest>(`/diagnostics/requests/${encodeURIComponent(id)}/schedule`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export async function recordDiagnosticResults(
  id: string,
  payload: DiagnosticResultPayload
): Promise<DiagnosticRequest> {
  return request<DiagnosticRequest>(`/diagnostics/requests/${encodeURIComponent(id)}/results`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function cancelDiagnosticRequest(
  id: string,
  reason?: string
): Promise<DiagnosticRequest> {
  const qs = reason ? `?reason=${encodeURIComponent(reason)}` : ''
  return request<DiagnosticRequest>(`/diagnostics/requests/${encodeURIComponent(id)}/cancel${qs}`, {
    method: 'POST',
  })
}

// ---------------------------------------------------------------------------
// Stage 7: Offline-First Synchronization APIs
// ---------------------------------------------------------------------------
export async function syncReferralsBatch(
  payload: SyncBatchRequest
): Promise<SyncBatchResponse> {
  return request<SyncBatchResponse>('/referrals/sync', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

// ---------------------------------------------------------------------------
// Stage 8: Follow-up & Care Coordination Task APIs
// ---------------------------------------------------------------------------
export async function getTasks(params?: {
  referral_id?: string
  patient_id?: string
  status?: string
  priority?: string
  assigned_actor_role?: string
  task_type?: string
  search?: string
}): Promise<FollowUpTask[]> {
  const query = new URLSearchParams()
  if (params?.referral_id) query.append('referral_id', params.referral_id)
  if (params?.patient_id) query.append('patient_id', params.patient_id)
  if (params?.status) query.append('status', params.status)
  if (params?.priority) query.append('priority', params.priority)
  if (params?.assigned_actor_role) query.append('assigned_actor_role', params.assigned_actor_role)
  if (params?.task_type) query.append('task_type', params.task_type)
  if (params?.search) query.append('search', params.search)
  const qs = query.toString() ? `?${query.toString()}` : ''
  return request<FollowUpTask[]>(`/tasks${qs}`)
}

export async function getTaskStats(): Promise<TaskStats> {
  return request<TaskStats>('/tasks/stats')
}

export async function getTask(id: string): Promise<FollowUpTask> {
  return request<FollowUpTask>(`/tasks/${encodeURIComponent(id)}`)
}

export async function createTask(payload: FollowUpTaskCreatePayload): Promise<FollowUpTask> {
  return request<FollowUpTask>('/tasks', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function updateTask(
  id: string,
  payload: FollowUpTaskUpdatePayload
): Promise<FollowUpTask> {
  return request<FollowUpTask>(`/tasks/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export async function completeTask(
  id: string,
  notes?: string,
  completedBy?: string,
  eventId?: string
): Promise<FollowUpTask> {
  return request<FollowUpTask>(`/tasks/${encodeURIComponent(id)}/complete`, {
    method: 'POST',
    body: JSON.stringify({
      status: 'completed',
      completion_notes: notes,
      completed_by: completedBy,
      event_id: eventId,
    }),
  })
}

export async function cancelTask(
  id: string,
  notes?: string,
  cancelledBy?: string,
  eventId?: string
): Promise<FollowUpTask> {
  return request<FollowUpTask>(`/tasks/${encodeURIComponent(id)}/cancel`, {
    method: 'POST',
    body: JSON.stringify({
      status: 'cancelled',
      completion_notes: notes,
      completed_by: cancelledBy,
      event_id: eventId,
    }),
  })
}

export async function getReferralTasks(referralId: string): Promise<FollowUpTask[]> {
  return request<FollowUpTask[]>(`/referrals/${encodeURIComponent(referralId)}/tasks`)
}

// ---------------------------------------------------------------------------
// Stage 9: FHIR R4 Interoperability APIs
// ---------------------------------------------------------------------------
export async function exportReferralFhir(referralId: string): Promise<Record<string, unknown>> {
  return request<Record<string, unknown>>(`/referrals/${encodeURIComponent(referralId)}/fhir`)
}

// Utility to generate client-side event UUID
export function generateEventId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}
