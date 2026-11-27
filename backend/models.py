"""CareBridge backend – SQLAlchemy ORM models.

Entities: Patient, Facility, Referral, ReferralEvent, SpecialistResponse.
Strict constraint: All data is synthetic; no real PHI.
"""

import uuid
from datetime import datetime, timezone

from sqlalchemy import (
    Column,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import relationship

from database import Base


def _uuid() -> str:
    return str(uuid.uuid4())


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


# ---------------------------------------------------------------------------
# Patient
# ---------------------------------------------------------------------------
class Patient(Base):
    __tablename__ = "patients"

    id = Column(String, primary_key=True, default=_uuid)
    synthetic_id = Column(String, nullable=False, unique=True, index=True)
    name = Column(String, nullable=False)
    age = Column(Integer, nullable=False)
    sex = Column(String, nullable=False)  # M / F / Other
    phone = Column(String, nullable=True)
    village = Column(String, nullable=True)
    clinical_notes = Column(Text, nullable=True)
    synthetic = Column(String, default="true")
    created_at = Column(DateTime, default=_utcnow)

    referrals = relationship("Referral", back_populates="patient")
    diagnostic_requests = relationship("DiagnosticRequest", back_populates="patient")
    tasks = relationship("FollowUpTask", back_populates="patient")


# ---------------------------------------------------------------------------
# Facility
# ---------------------------------------------------------------------------
class Facility(Base):
    __tablename__ = "facilities"

    id = Column(String, primary_key=True, default=_uuid)
    name = Column(String, nullable=False)
    facility_type = Column(String, nullable=False)  # PHC / CHC / DH / SDH / HSC
    district = Column(String, nullable=True)
    contact = Column(String, nullable=True)
    capabilities = Column(Text, nullable=True)
    synthetic = Column(String, default="true")

    referrals_as_source = relationship(
        "Referral",
        foreign_keys="Referral.source_facility_id",
        back_populates="source_facility",
    )
    referrals_as_dest = relationship(
        "Referral",
        foreign_keys="Referral.destination_facility_id",
        back_populates="destination_facility",
    )
    diagnostic_capabilities = relationship(
        "DiagnosticCapability",
        back_populates="facility",
        cascade="all, delete-orphan",
    )
    availability_reports = relationship(
        "DiagnosticAvailabilityReport",
        back_populates="facility",
        cascade="all, delete-orphan",
        order_by="DiagnosticAvailabilityReport.reported_at.desc()",
    )
    diagnostic_requests = relationship(
        "DiagnosticRequest",
        back_populates="facility",
    )


# ---------------------------------------------------------------------------
# Referral
# ---------------------------------------------------------------------------
REFERRAL_STATUSES = (
    "created",
    "awaiting_ack",
    "acknowledged",
    "attended",
    "did_not_attend",
    "redirected",
    "awaiting_feedback",
    "feedback_received",
    "clarification_needed",
    "follow_up",
    "completed",
    "cancelled",
)

OPERATIONAL_DISPOSITIONS = (
    "assessed",
    "redirected",
    "did_not_attend",
    "unable_to_process",
)

SPECIALIST_RESPONSE_TYPES = (
    "guidance",
    "clarification_needed",
    "in_person_recommended",
    "redirected",
    "unable_to_review",
)


class Referral(Base):
    __tablename__ = "referrals"

    id = Column(String, primary_key=True, default=_uuid)
    patient_id = Column(String, ForeignKey("patients.id"), nullable=False)
    source_facility_id = Column(String, ForeignKey("facilities.id"), nullable=False)
    destination_facility_id = Column(String, ForeignKey("facilities.id"), nullable=False)
    reason = Column(Text, nullable=False)
    priority = Column(String, nullable=False, default="routine")  # routine / urgent / emergency
    status = Column(String, nullable=False, default="created")
    synthetic = Column(String, default="true")

    # Receiving Facility Operational Tracking (Stage 4)
    attendance_status = Column(String, nullable=True)  # attended / no_show
    attended_at = Column(DateTime, nullable=True)
    disposition = Column(String, nullable=True)  # assessed / redirected / did_not_attend / unable_to_process
    disposition_notes = Column(Text, nullable=True)

    created_at = Column(DateTime, default=_utcnow)
    updated_at = Column(DateTime, default=_utcnow, onupdate=_utcnow)

    patient = relationship("Patient", back_populates="referrals")
    source_facility = relationship(
        "Facility",
        foreign_keys=[source_facility_id],
        back_populates="referrals_as_source",
    )
    destination_facility = relationship(
        "Facility",
        foreign_keys=[destination_facility_id],
        back_populates="referrals_as_dest",
    )
    events = relationship(
        "ReferralEvent",
        back_populates="referral",
        order_by="ReferralEvent.server_sequence",
        cascade="all, delete-orphan",
    )
    specialist_responses = relationship(
        "SpecialistResponse",
        back_populates="referral",
        order_by="SpecialistResponse.created_at.desc()",
        cascade="all, delete-orphan",
    )
    diagnostic_requests = relationship(
        "DiagnosticRequest",
        back_populates="referral",
        order_by="DiagnosticRequest.created_at.desc()",
        cascade="all, delete-orphan",
    )
    tasks = relationship(
        "FollowUpTask",
        back_populates="referral",
        order_by="FollowUpTask.created_at.desc()",
        cascade="all, delete-orphan",
    )


# ---------------------------------------------------------------------------
# SpecialistResponse (Stage 5 Specialist Clinical Feedback Entity)
# ---------------------------------------------------------------------------
class SpecialistResponse(Base):
    __tablename__ = "specialist_responses"

    id = Column(String, primary_key=True, default=_uuid)
    referral_id = Column(String, ForeignKey("referrals.id"), nullable=False, index=True)
    specialist_id = Column(String, nullable=True)  # e.g. "SPEC-DH-01"
    specialist_name = Column(String, nullable=False, default="Dr. A. Sharma (Consultant)")
    specialty = Column(String, nullable=True, default="General Medicine")

    # Response type: guidance | clarification_needed | in_person_recommended | redirected | unable_to_review
    response_type = Column(String, nullable=False)

    content = Column(Text, nullable=False)  # Clinician guidance / findings / response
    recommendations = Column(Text, nullable=True)  # Operational or clinical follow-up recommendations

    # Specific response nuances
    clarification_questions = Column(Text, nullable=True)  # Clarification questions if requested
    in_person_urgency = Column(String, nullable=True)  # e.g. "within_48h", "within_1_week", "routine_opd"
    redirect_facility_id = Column(String, ForeignKey("facilities.id"), nullable=True)

    synthetic = Column(String, default="true")
    created_at = Column(DateTime, default=_utcnow)

    referral = relationship("Referral", back_populates="specialist_responses")
    redirect_facility = relationship("Facility", foreign_keys=[redirect_facility_id])


# ---------------------------------------------------------------------------
# ReferralEvent (Append-only audit trail)
# ---------------------------------------------------------------------------
EVENT_TYPES = (
    "ReferralCreated",
    "FacilityAcked",
    "PatientAttended",
    "OperationalDisposition",
    "SpecialistFeedback",
    "ClarificationRequest",
    "ClarificationResponse",
    "DiagnosticScheduled",
    "DiagnosticResult",
    "FollowUpTask",
    "TaskCompleted",
)


class ReferralEvent(Base):
    __tablename__ = "referral_events"

    id = Column(Integer, primary_key=True, autoincrement=True)
    referral_id = Column(String, ForeignKey("referrals.id"), nullable=False, index=True)
    event_id = Column(String, nullable=False, unique=True, index=True)  # client-generated UUID
    event_type = Column(String, nullable=False)
    description = Column(Text, nullable=True)
    device_timestamp = Column(DateTime, nullable=True)
    server_timestamp = Column(DateTime, default=_utcnow)
    server_sequence = Column(Integer, nullable=True, index=True)

    referral = relationship("Referral", back_populates="events")


# ---------------------------------------------------------------------------
# Stage 6: Diagnostic Coordination Models
# ---------------------------------------------------------------------------
DIAGNOSTIC_STATUSES = (
    "requested",
    "scheduled",
    "completed",
    "cancelled",
)

DIAGNOSTIC_CATEGORIES = (
    "radiology",
    "laboratory",
    "cardiology",
    "pathology",
    "other",
)

AVAILABILITY_STATUSES = (
    "operational",
    "limited_capacity",
    "unavailable",
    "maintenance",
)


class DiagnosticCapability(Base):
    """Exposed diagnostic capabilities supported by a facility."""
    __tablename__ = "diagnostic_capabilities"

    id = Column(String, primary_key=True, default=_uuid)
    facility_id = Column(String, ForeignKey("facilities.id"), nullable=False, index=True)
    service_code = Column(String, nullable=False, index=True)  # e.g. USG_ABDOMEN, CHEST_XRAY, CBC
    service_name = Column(String, nullable=False)  # e.g. "Ultrasound Abdomen"
    category = Column(String, nullable=False)  # radiology | laboratory | cardiology | pathology | other
    description = Column(Text, nullable=True)
    synthetic = Column(String, default="true")
    created_at = Column(DateTime, default=_utcnow)

    facility = relationship("Facility", back_populates="diagnostic_capabilities")


class DiagnosticAvailabilityReport(Base):
    """Time-qualified reported availability for a diagnostic service at a facility.

    Note: Represents self-reported operational status, not live verified nationwide inventory.
    """
    __tablename__ = "diagnostic_availability_reports"

    id = Column(String, primary_key=True, default=_uuid)
    facility_id = Column(String, ForeignKey("facilities.id"), nullable=False, index=True)
    service_code = Column(String, nullable=False, index=True)
    operational_status = Column(String, nullable=False)  # operational | limited_capacity | unavailable | maintenance
    reported_by = Column(String, nullable=False)  # e.g. "Lab In-charge P. Das"
    reported_at = Column(DateTime, default=_utcnow, index=True)
    limitations_notes = Column(Text, nullable=True)  # e.g. "Single sonographer on duty; morning shift only"
    synthetic = Column(String, default="true")

    facility = relationship("Facility", back_populates="availability_reports")


class DiagnosticRequest(Base):
    """Diagnostic service request linked to a clinical referral and performing facility.

    Transitions: requested -> scheduled -> completed (or cancelled).
    Strict constraint: All results are synthetic observational data; no AI clinical diagnosis.
    """
    __tablename__ = "diagnostic_requests"

    id = Column(String, primary_key=True, default=_uuid)
    referral_id = Column(String, ForeignKey("referrals.id"), nullable=False, index=True)
    patient_id = Column(String, ForeignKey("patients.id"), nullable=False, index=True)
    facility_id = Column(String, ForeignKey("facilities.id"), nullable=False, index=True)  # performing facility

    service_code = Column(String, nullable=False)  # e.g. USG_ABDOMEN, CHEST_XRAY, CBC
    service_name = Column(String, nullable=False)  # e.g. "Ultrasound Abdomen"
    category = Column(String, nullable=False, default="radiology")  # radiology | laboratory | cardiology | etc.
    clinical_indication = Column(Text, nullable=False)
    priority = Column(String, nullable=False, default="routine")  # routine | urgent | emergency

    # Lifecycle status: requested | scheduled | completed | cancelled
    status = Column(String, nullable=False, default="requested", index=True)

    # Scheduling details
    scheduled_date = Column(String, nullable=True)
    notes = Column(Text, nullable=True)
    requesting_actor = Column(String, nullable=False, default="Frontline Healthcare Team")

    # Completion & Result metadata (Strictly factual/observational)
    performing_technician_or_lab = Column(String, nullable=True)
    completed_at = Column(DateTime, nullable=True)
    result_summary = Column(Text, nullable=True)
    document_reference_id = Column(String, nullable=True)  # synthetic e.g. "SYN-DOC-RAD-4401"

    # Client-generated event UUID for retry-safe deduplication
    client_event_id = Column(String, nullable=True, unique=True, index=True)

    synthetic = Column(String, default="true")
    created_at = Column(DateTime, default=_utcnow)
    updated_at = Column(DateTime, default=_utcnow, onupdate=_utcnow)

    referral = relationship("Referral", back_populates="diagnostic_requests")
    patient = relationship("Patient", back_populates="diagnostic_requests")
    facility = relationship("Facility", foreign_keys=[facility_id], back_populates="diagnostic_requests")


# ---------------------------------------------------------------------------
# Stage 8: Follow-up & Care Coordination Tasks
# ---------------------------------------------------------------------------
TASK_STATUSES = (
    "open",
    "in_progress",
    "completed",
    "cancelled",
)

TASK_PRIORITIES = (
    "routine",
    "urgent",
    "emergency",
)

TASK_TYPES = (
    "clarification",
    "diagnostic_coordination",
    "patient_followup",
    "referral_coordination",
    "other",
)

TASK_ACTOR_ROLES = (
    "asha_worker",
    "anm_nurse",
    "chc_coordinator",
    "medical_officer",
    "diagnostic_desk",
)


class FollowUpTask(Base):
    """Stage 8: Follow-up and care coordination tasks linked to referral journeys.

    Tracks operational action items (such as clarification follow-up, diagnostic transport,
    patient visit check-in) without automated AI diagnosis or treatment prescribing.
    """
    __tablename__ = "follow_up_tasks"

    id = Column(String, primary_key=True, default=_uuid)
    referral_id = Column(String, ForeignKey("referrals.id"), nullable=False, index=True)
    patient_id = Column(String, ForeignKey("patients.id"), nullable=False, index=True)
    title = Column(String, nullable=False)
    description = Column(Text, nullable=True)
    task_type = Column(String, nullable=False, default="patient_followup", index=True)
    priority = Column(String, nullable=False, default="routine", index=True)
    status = Column(String, nullable=False, default="open", index=True)

    assigned_actor_role = Column(String, nullable=False, default="asha_worker", index=True)
    assigned_actor_name = Column(String, nullable=True)
    due_date = Column(String, nullable=True)  # ISO string or YYYY-MM-DD

    # Completion / Outcome tracking
    completion_notes = Column(Text, nullable=True)
    completed_at = Column(DateTime, nullable=True)
    completed_by = Column(String, nullable=True)

    # Client event UUID for idempotent deduplication
    client_event_id = Column(String, nullable=True, unique=True, index=True)

    synthetic = Column(String, default="true")
    created_at = Column(DateTime, default=_utcnow)
    updated_at = Column(DateTime, default=_utcnow, onupdate=_utcnow)

    referral = relationship("Referral", back_populates="tasks")
    patient = relationship("Patient", back_populates="tasks")

