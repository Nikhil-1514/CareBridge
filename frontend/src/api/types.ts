/**
 * Core TypeScript types for CareBridge frontend matching backend Pydantic schemas.
 * All clinical data is synthetic.
 */

export interface Patient {
  id: string
  synthetic_id: string
  name: string
  age: number
  sex: 'M' | 'F' | 'Other' | string
  phone?: string
  village?: string
  clinical_notes?: string
  synthetic: string
  created_at?: string
}

export interface Facility {
  id: string
  name: string
  facility_type: 'PHC' | 'CHC' | 'DH' | 'SDH' | 'HSC' | string
  district?: string
  contact?: string
  capabilities?: string
  synthetic: string
}

export type ReferralPriority = 'routine' | 'urgent' | 'emergency'

export type ReferralStatus =
  | 'created'
  | 'awaiting_ack'
  | 'acknowledged'
  | 'attended'
  | 'did_not_attend'
  | 'redirected'
  | 'awaiting_feedback'
  | 'feedback_received'
  | 'clarification_needed'
  | 'follow_up'
  | 'completed'
  | 'cancelled'

export type OperationalDispositionType =
  | 'assessed'
  | 'redirected'
  | 'did_not_attend'
  | 'unable_to_process'

export type SpecialistResponseType =
  | 'guidance'
  | 'clarification_needed'
  | 'in_person_recommended'
  | 'redirected'
  | 'unable_to_review'

export interface SpecialistResponse {
  id: string
  referral_id: string
  specialist_id?: string
  specialist_name: string
  specialty?: string
  response_type: SpecialistResponseType
  content: string
  recommendations?: string
  clarification_questions?: string
  in_person_urgency?: string
  redirect_facility_id?: string
  redirect_facility?: Facility
  synthetic: string
  created_at?: string
}

export interface SpecialistResponsePayload {
  response_type: SpecialistResponseType
  content: string
  recommendations?: string
  clarification_questions?: string
  in_person_urgency?: string
  redirect_facility_id?: string
  specialist_name?: string
  specialist_id?: string
  specialty?: string
  event_id?: string
}

export interface Referral {
  id: string
  patient_id: string
  source_facility_id: string
  destination_facility_id: string
  reason: string
  priority: ReferralPriority
  status: ReferralStatus
  synthetic: string

  // Receiving Facility Operational Tracking (Stage 4)
  attendance_status?: 'attended' | 'no_show' | string
  attended_at?: string
  disposition?: OperationalDispositionType | string
  disposition_notes?: string

  created_at?: string
  updated_at?: string
  patient?: Patient
  source_facility?: Facility
  destination_facility?: Facility
  specialist_responses?: SpecialistResponse[]
  diagnostic_requests?: DiagnosticRequest[]
  tasks?: FollowUpTask[]
}

export interface ReferralEvent {
  id: number
  referral_id: string
  event_id: string
  event_type: string
  description?: string
  device_timestamp?: string
  server_timestamp?: string
  server_sequence?: number
}

export interface ReferralCreatePayload {
  id?: string
  patient_id: string
  source_facility_id: string
  destination_facility_id: string
  reason: string
  priority: ReferralPriority
  event_id?: string
  device_timestamp?: string
}

export interface AcknowledgePayload {
  notes?: string
  actor_name?: string
  event_id?: string
}

export interface AttendancePayload {
  attended: boolean
  attended_at?: string
  notes?: string
  actor_name?: string
  event_id?: string
}

export interface DispositionPayload {
  disposition_type: OperationalDispositionType
  notes: string
  redirect_facility_id?: string
  actor_name?: string
  event_id?: string
}

export type DemoRole = 'receiving_facility' | 'frontline' | 'specialist'

export interface DashboardStats {
  totalPatients: number
  totalFacilities: number
  totalReferrals: number
  statusBreakdown: Record<string, number>
  recentReferrals: Referral[]
}

// ---------------------------------------------------------------------------
// Stage 6: Diagnostic Coordination Types
// ---------------------------------------------------------------------------
export type DiagnosticCategory = 'radiology' | 'laboratory' | 'cardiology' | 'pathology' | 'other'

export type DiagnosticStatus = 'requested' | 'scheduled' | 'completed' | 'cancelled'

export type AvailabilityStatus = 'operational' | 'limited_capacity' | 'unavailable' | 'maintenance'

export interface DiagnosticCapability {
  id: string
  facility_id: string
  service_code: string
  service_name: string
  category: DiagnosticCategory
  description?: string
  synthetic: string
  facility?: Facility
}

export interface DiagnosticAvailabilityReport {
  id: string
  facility_id: string
  service_code: string
  operational_status: AvailabilityStatus
  reported_by: string
  reported_at?: string
  limitations_notes?: string
  synthetic: string
  facility?: Facility
}

export interface DiagnosticRequest {
  id: string
  referral_id: string
  patient_id: string
  facility_id: string
  service_code: string
  service_name: string
  category: DiagnosticCategory
  clinical_indication: string
  priority: ReferralPriority
  status: DiagnosticStatus
  scheduled_date?: string
  notes?: string
  requesting_actor: string
  performing_technician_or_lab?: string
  completed_at?: string
  result_summary?: string
  document_reference_id?: string
  synthetic: string
  created_at?: string
  updated_at?: string
  facility?: Facility
  patient?: Patient
}

export interface DiagnosticRequestPayload {
  referral_id: string
  facility_id: string
  service_code: string
  service_name: string
  category?: DiagnosticCategory
  clinical_indication: string
  priority?: ReferralPriority
  scheduled_date?: string
  notes?: string
  requesting_actor?: string
  event_id?: string
}

export interface DiagnosticSchedulePayload {
  scheduled_date: string
  notes?: string
  actor_name?: string
  event_id?: string
}

export interface DiagnosticResultPayload {
  result_summary: string
  performing_technician_or_lab: string
  document_reference_id?: string
  notes?: string
  event_id?: string
}

export interface AvailabilityReportPayload {
  facility_id: string
  service_code: string
  operational_status: AvailabilityStatus
  reported_by: string
  limitations_notes?: string
}

// ---------------------------------------------------------------------------
// Stage 7: Offline-First Synchronization Types
// ---------------------------------------------------------------------------
export interface SyncOperationItem {
  client_referral_id?: string
  event_id: string
  operation?: string
  payload: ReferralCreatePayload
  client_timestamp?: string
}

export interface SyncBatchRequest {
  sync_id?: string
  items: SyncOperationItem[]
}

export interface SyncItemResult {
  event_id: string
  client_referral_id?: string
  server_referral_id?: string
  status: 'synced' | 'duplicate' | 'conflict' | 'error'
  detail?: string
  referral?: Referral
}

export interface SyncBatchResponse {
  sync_id: string
  processed_count: number
  synced_count: number
  failed_count: number
  results: SyncItemResult[]
}

// ---------------------------------------------------------------------------
// Stage 8: Follow-up & Care Coordination Tasks
// ---------------------------------------------------------------------------
export type TaskStatus = 'open' | 'in_progress' | 'completed' | 'cancelled'
export type TaskPriority = 'routine' | 'urgent' | 'emergency'
export type TaskType = 'clarification' | 'diagnostic_coordination' | 'patient_followup' | 'referral_coordination' | 'other'
export type TaskRole = 'asha_worker' | 'anm_nurse' | 'chc_coordinator' | 'medical_officer' | 'diagnostic_desk'

export interface FollowUpTask {
  id: string
  referral_id: string
  patient_id: string
  title: string
  description?: string
  task_type: TaskType
  priority: TaskPriority
  status: TaskStatus
  assigned_actor_role: TaskRole
  assigned_actor_name?: string
  due_date?: string
  completion_notes?: string
  completed_at?: string
  completed_by?: string
  synthetic: string
  created_at?: string
  updated_at?: string
  patient?: Patient
  referral?: Referral
}

export interface TaskStats {
  total: number
  open: number
  in_progress: number
  completed: number
  cancelled: number
  overdue: number
  urgent_or_emergency: number
}

export interface FollowUpTaskCreatePayload {
  referral_id: string
  title: string
  description?: string
  task_type?: TaskType
  priority?: TaskPriority
  assigned_actor_role?: TaskRole
  assigned_actor_name?: string
  due_date?: string
  event_id?: string
}

export interface FollowUpTaskUpdatePayload {
  title?: string
  description?: string
  task_type?: TaskType
  priority?: TaskPriority
  status?: TaskStatus
  assigned_actor_role?: TaskRole
  assigned_actor_name?: string
  due_date?: string
  completion_notes?: string
  completed_by?: string
  event_id?: string
}

