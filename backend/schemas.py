"""Pydantic schemas for request / response validation."""

from datetime import datetime
from typing import Optional
from pydantic import BaseModel, Field


# ---------------------------------------------------------------------------
# Patient
# ---------------------------------------------------------------------------
class PatientOut(BaseModel):
    id: str
    synthetic_id: str
    name: str
    age: int
    sex: str
    phone: Optional[str] = None
    village: Optional[str] = None
    clinical_notes: Optional[str] = None
    synthetic: str = "true"
    created_at: Optional[datetime] = None

    model_config = {"from_attributes": True}


# ---------------------------------------------------------------------------
# Facility
# ---------------------------------------------------------------------------
class FacilityOut(BaseModel):
    id: str
    name: str
    facility_type: str
    district: Optional[str] = None
    contact: Optional[str] = None
    capabilities: Optional[str] = None
    synthetic: str = "true"

    model_config = {"from_attributes": True}


# ---------------------------------------------------------------------------
# Specialist Response Schemas (Stage 5)
# ---------------------------------------------------------------------------
class SpecialistResponseCreate(BaseModel):
    response_type: str = Field(
        pattern="^(guidance|clarification_needed|in_person_recommended|redirected|unable_to_review)$",
        description="Structured response type from specialist review",
    )
    content: str = Field(min_length=5, description="Clinical guidance or review findings")
    recommendations: Optional[str] = Field(
        default=None, description="Operational follow-up or next action recommendations"
    )
    clarification_questions: Optional[str] = Field(
        default=None, description="Specific questions if additional information is required"
    )
    in_person_urgency: Optional[str] = Field(
        default=None, description="Urgency window if in-person evaluation is recommended"
    )
    redirect_facility_id: Optional[str] = Field(
        default=None, description="Target facility if redirection is recommended"
    )
    specialist_name: Optional[str] = "Dr. A. Sharma (Specialist Consultant)"
    specialist_id: Optional[str] = "SPEC-DH-01"
    specialty: Optional[str] = "Internal Medicine"
    event_id: Optional[str] = Field(
        default=None, description="Client-generated event UUID for append-only timeline event"
    )


class SpecialistResponseOut(BaseModel):
    id: str
    referral_id: str
    specialist_id: Optional[str] = None
    specialist_name: str
    specialty: Optional[str] = None
    response_type: str
    content: str
    recommendations: Optional[str] = None
    clarification_questions: Optional[str] = None
    in_person_urgency: Optional[str] = None
    redirect_facility_id: Optional[str] = None
    redirect_facility: Optional[FacilityOut] = None
    synthetic: str = "true"
    created_at: Optional[datetime] = None

    model_config = {"from_attributes": True}


# ---------------------------------------------------------------------------
# Referral
# ---------------------------------------------------------------------------
class ReferralCreate(BaseModel):
    id: Optional[str] = None  # Client-generated UUID for offline-first creation
    patient_id: str
    source_facility_id: str
    destination_facility_id: str
    reason: str
    priority: str = Field(default="routine", pattern="^(routine|urgent|emergency)$")
    event_id: Optional[str] = None  # client-generated UUID for initial event
    device_timestamp: Optional[datetime] = None


class ReferralOut(BaseModel):
    id: str
    patient_id: str
    source_facility_id: str
    destination_facility_id: str
    reason: str
    priority: str
    status: str
    synthetic: str = "true"

    # Stage 4 Receiving Facility Fields
    attendance_status: Optional[str] = None
    attended_at: Optional[datetime] = None
    disposition: Optional[str] = None
    disposition_notes: Optional[str] = None

    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    model_config = {"from_attributes": True}


class ReferralDetail(ReferralOut):
    patient: Optional[PatientOut] = None
    source_facility: Optional[FacilityOut] = None
    destination_facility: Optional[FacilityOut] = None
    specialist_responses: list[SpecialistResponseOut] = []
    diagnostic_requests: list["DiagnosticRequestOut"] = []
    tasks: list["FollowUpTaskOut"] = []


# ---------------------------------------------------------------------------
# Stage 4 Receiving Facility Action Request Schemas
# ---------------------------------------------------------------------------
class ReferralAcknowledgeRequest(BaseModel):
    event_id: Optional[str] = None
    notes: Optional[str] = None
    actor_name: Optional[str] = "Receiving Facility Desk"


class ReferralAttendanceRequest(BaseModel):
    attended: bool
    attended_at: Optional[datetime] = None
    notes: Optional[str] = None
    actor_name: Optional[str] = "Receiving Facility Desk"
    event_id: Optional[str] = None


class ReferralDispositionRequest(BaseModel):
    disposition_type: str = Field(
        pattern="^(assessed|redirected|did_not_attend|unable_to_process)$",
        description="Sensible operational disposition outcome",
    )
    notes: str = Field(min_length=3, description="Operational notes or reason")
    redirect_facility_id: Optional[str] = None
    actor_name: Optional[str] = "Receiving Facility Desk"
    event_id: Optional[str] = None


# ---------------------------------------------------------------------------
# ReferralEvent
# ---------------------------------------------------------------------------
class ReferralEventOut(BaseModel):
    id: int
    referral_id: str
    event_id: str
    event_type: str
    description: Optional[str] = None
    device_timestamp: Optional[datetime] = None
    server_timestamp: Optional[datetime] = None
    server_sequence: Optional[int] = None

    model_config = {"from_attributes": True}


# ---------------------------------------------------------------------------
# Stage 6: Diagnostic Coordination Schemas
# ---------------------------------------------------------------------------
class DiagnosticCapabilityOut(BaseModel):
    id: str
    facility_id: str
    service_code: str
    service_name: str
    category: str
    description: Optional[str] = None
    synthetic: str = "true"
    facility: Optional[FacilityOut] = None

    model_config = {"from_attributes": True}


class DiagnosticAvailabilityOut(BaseModel):
    id: str
    facility_id: str
    service_code: str
    operational_status: str
    reported_by: str
    reported_at: Optional[datetime] = None
    limitations_notes: Optional[str] = None
    synthetic: str = "true"
    facility: Optional[FacilityOut] = None

    model_config = {"from_attributes": True}


class DiagnosticAvailabilityCreate(BaseModel):
    facility_id: str
    service_code: str
    operational_status: str = Field(
        pattern="^(operational|limited_capacity|unavailable|maintenance)$",
        description="Reported operational availability status",
    )
    reported_by: str = Field(min_length=2, description="Staff member reporting availability status")
    limitations_notes: Optional[str] = None


class DiagnosticRequestCreate(BaseModel):
    referral_id: str
    facility_id: str
    service_code: str
    service_name: str
    category: str = Field(default="radiology", pattern="^(radiology|laboratory|cardiology|pathology|other)$")
    clinical_indication: str = Field(min_length=5, description="Reason for diagnostic test")
    priority: str = Field(default="routine", pattern="^(routine|urgent|emergency)$")
    scheduled_date: Optional[str] = None
    notes: Optional[str] = None
    requesting_actor: Optional[str] = "Frontline Healthcare Team"
    event_id: Optional[str] = None


class DiagnosticScheduleRequest(BaseModel):
    scheduled_date: str = Field(min_length=3, description="Date or slot for scheduled test")
    notes: Optional[str] = None
    actor_name: Optional[str] = "Diagnostic Desk"
    event_id: Optional[str] = None


class DiagnosticResultCreate(BaseModel):
    result_summary: str = Field(min_length=5, description="Descriptive observational finding")
    performing_technician_or_lab: str = Field(min_length=2, description="Technician or laboratory department name")
    document_reference_id: Optional[str] = None
    notes: Optional[str] = None
    event_id: Optional[str] = None


class DiagnosticRequestOut(BaseModel):
    id: str
    referral_id: str
    patient_id: str
    facility_id: str
    service_code: str
    service_name: str
    category: str
    clinical_indication: str
    priority: str
    status: str
    scheduled_date: Optional[str] = None
    notes: Optional[str] = None
    requesting_actor: str
    performing_technician_or_lab: Optional[str] = None
    completed_at: Optional[datetime] = None
    result_summary: Optional[str] = None
    document_reference_id: Optional[str] = None
    synthetic: str = "true"
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None
    facility: Optional[FacilityOut] = None
    patient: Optional[PatientOut] = None

    model_config = {"from_attributes": True}


# ---------------------------------------------------------------------------
# Stage 7: Offline-First Synchronization Schemas
# ---------------------------------------------------------------------------
class SyncOperationItem(BaseModel):
    client_referral_id: Optional[str] = None
    event_id: str
    operation: str = "create_referral"
    payload: ReferralCreate
    client_timestamp: Optional[datetime] = None


class SyncBatchRequest(BaseModel):
    sync_id: Optional[str] = None
    items: list[SyncOperationItem]


class SyncItemResult(BaseModel):
    event_id: str
    client_referral_id: Optional[str] = None
    server_referral_id: Optional[str] = None
    status: str  # "synced" | "duplicate" | "conflict" | "error"
    detail: Optional[str] = None
    referral: Optional[ReferralDetail] = None


class SyncBatchResponse(BaseModel):
    sync_id: str
    processed_count: int
    synced_count: int
    failed_count: int
    results: list[SyncItemResult]


# ---------------------------------------------------------------------------
# Stage 8: Follow-up & Care Coordination Task Schemas
# ---------------------------------------------------------------------------
TASK_STATUS_PATTERN = "^(open|in_progress|completed|cancelled)$"
TASK_PRIORITY_PATTERN = "^(routine|urgent|emergency)$"
TASK_TYPE_PATTERN = "^(clarification|diagnostic_coordination|patient_followup|referral_coordination|other)$"
TASK_ROLE_PATTERN = "^(asha_worker|anm_nurse|chc_coordinator|medical_officer|diagnostic_desk)$"


class FollowUpTaskCreate(BaseModel):
    referral_id: str
    title: str = Field(min_length=3, max_length=200, description="Task headline")
    description: Optional[str] = Field(default=None, description="Detailed instructions or context")
    task_type: str = Field(default="patient_followup", pattern=TASK_TYPE_PATTERN)
    priority: str = Field(default="routine", pattern=TASK_PRIORITY_PATTERN)
    assigned_actor_role: str = Field(
        default="asha_worker",
        pattern=TASK_ROLE_PATTERN,
        description="Assigned role: asha_worker, anm_nurse, chc_coordinator, medical_officer, diagnostic_desk",
    )
    assigned_actor_name: Optional[str] = Field(default=None, description="Specific actor name if known")
    due_date: Optional[str] = Field(default=None, description="Target completion date/time (ISO or YYYY-MM-DD)")
    event_id: Optional[str] = Field(default=None, description="Client-generated UUID for timeline event & idempotency")


class FollowUpTaskUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=3, max_length=200)
    description: Optional[str] = None
    task_type: Optional[str] = Field(default=None, pattern=TASK_TYPE_PATTERN)
    priority: Optional[str] = Field(default=None, pattern=TASK_PRIORITY_PATTERN)
    status: Optional[str] = Field(default=None, pattern=TASK_STATUS_PATTERN)
    assigned_actor_role: Optional[str] = Field(default=None, pattern=TASK_ROLE_PATTERN)
    assigned_actor_name: Optional[str] = None
    due_date: Optional[str] = None
    completion_notes: Optional[str] = None
    completed_by: Optional[str] = None
    event_id: Optional[str] = None


class FollowUpTaskStatusUpdate(BaseModel):
    status: str = Field(pattern=TASK_STATUS_PATTERN)
    completion_notes: Optional[str] = None
    completed_by: Optional[str] = None
    event_id: Optional[str] = None


class FollowUpTaskOut(BaseModel):
    id: str
    referral_id: str
    patient_id: str
    title: str
    description: Optional[str] = None
    task_type: str
    priority: str
    status: str
    assigned_actor_role: str
    assigned_actor_name: Optional[str] = None
    due_date: Optional[str] = None
    completion_notes: Optional[str] = None
    completed_at: Optional[datetime] = None
    completed_by: Optional[str] = None
    synthetic: str = "true"
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    patient: Optional[PatientOut] = None
    referral: Optional[ReferralOut] = None

    model_config = {"from_attributes": True}


class TaskStatsOut(BaseModel):
    total: int
    open: int
    in_progress: int
    completed: int
    cancelled: int
    overdue: int
    urgent_or_emergency: int

