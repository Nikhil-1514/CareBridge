"""CareBridge API – Diagnostic Coordination Router (Stage 6).

Coordinates diagnostic requests, facility capabilities, and time-qualified availability reports.
Strict constraints:
- All data is synthetic; strictly informational workflow.
- No AI diagnosis or autonomous clinical interpretation.
- Availability represents self-reported status, not live verified nationwide inventory.
- Append-only events emitted to referral audit timeline with monotonic sequence numbers.
"""

import uuid
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from database import get_db
from models import (
    DiagnosticCapability,
    DiagnosticAvailabilityReport,
    DiagnosticRequest,
    Referral,
    Facility,
    Patient,
    ReferralEvent,
    DIAGNOSTIC_STATUSES,
    AVAILABILITY_STATUSES,
)
from schemas import (
    DiagnosticCapabilityOut,
    DiagnosticAvailabilityOut,
    DiagnosticAvailabilityCreate,
    DiagnosticRequestCreate,
    DiagnosticScheduleRequest,
    DiagnosticResultCreate,
    DiagnosticRequestOut,
)

router = APIRouter(prefix="/api/diagnostics", tags=["diagnostics"])


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _next_sequence(db: Session, referral_id: str) -> int:
    """Return the next monotonic sequence number for a referral's timeline."""
    current_max = (
        db.query(func.max(ReferralEvent.server_sequence))
        .filter(ReferralEvent.referral_id == referral_id)
        .scalar()
    )
    return (current_max or 0) + 1


# ---------------------------------------------------------------------------
# 1. Facility Diagnostic Capabilities
# ---------------------------------------------------------------------------
@router.get("/capabilities", response_model=list[DiagnosticCapabilityOut])
def get_capabilities(
    facility_id: Optional[str] = None,
    category: Optional[str] = None,
    db: Session = Depends(get_db),
):
    """List supported diagnostic capabilities across facilities."""
    query = (
        db.query(DiagnosticCapability)
        .options(joinedload(DiagnosticCapability.facility))
        .order_by(DiagnosticCapability.service_name.asc())
    )
    if facility_id:
        query = query.filter(DiagnosticCapability.facility_id == facility_id)
    if category:
        query = query.filter(DiagnosticCapability.category == category)
    return query.all()


# ---------------------------------------------------------------------------
# 2. Time-Qualified Availability Reports
# ---------------------------------------------------------------------------
@router.get("/availability", response_model=list[DiagnosticAvailabilityOut])
def get_availability_reports(
    facility_id: Optional[str] = None,
    service_code: Optional[str] = None,
    db: Session = Depends(get_db),
):
    """Retrieve time-qualified diagnostic availability reports with provenance.

    Note: These reflect facility self-reported status, not live nationwide inventory.
    """
    query = (
        db.query(DiagnosticAvailabilityReport)
        .options(joinedload(DiagnosticAvailabilityReport.facility))
        .order_by(DiagnosticAvailabilityReport.reported_at.desc())
    )
    if facility_id:
        query = query.filter(DiagnosticAvailabilityReport.facility_id == facility_id)
    if service_code:
        query = query.filter(DiagnosticAvailabilityReport.service_code == service_code)
    return query.all()


@router.post("/availability", response_model=DiagnosticAvailabilityOut, status_code=status.HTTP_201_CREATED)
def record_availability_report(
    payload: DiagnosticAvailabilityCreate,
    db: Session = Depends(get_db),
):
    """Record a new time-qualified availability report for a diagnostic service."""
    facility = db.query(Facility).filter(Facility.id == payload.facility_id).first()
    if not facility:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Facility '{payload.facility_id}' not found.",
        )

    report = DiagnosticAvailabilityReport(
        id=str(uuid.uuid4()),
        facility_id=facility.id,
        service_code=payload.service_code,
        operational_status=payload.operational_status,
        reported_by=payload.reported_by.strip(),
        reported_at=_utcnow(),
        limitations_notes=payload.limitations_notes.strip() if payload.limitations_notes else None,
        synthetic="true",
    )
    db.add(report)
    db.commit()
    db.refresh(report)
    return report


# ---------------------------------------------------------------------------
# 3. Diagnostic Requests CRUD & Lifecycle
# ---------------------------------------------------------------------------
@router.get("/requests", response_model=list[DiagnosticRequestOut])
def get_diagnostic_requests(
    referral_id: Optional[str] = None,
    facility_id: Optional[str] = None,
    status_filter: Optional[str] = Query(None, alias="status"),
    priority: Optional[str] = None,
    db: Session = Depends(get_db),
):
    """List diagnostic requests with optional filters."""
    query = (
        db.query(DiagnosticRequest)
        .options(
            joinedload(DiagnosticRequest.facility),
            joinedload(DiagnosticRequest.patient),
        )
        .order_by(DiagnosticRequest.created_at.desc())
    )
    if referral_id:
        query = query.filter(DiagnosticRequest.referral_id == referral_id)
    if facility_id:
        query = query.filter(DiagnosticRequest.facility_id == facility_id)
    if status_filter:
        query = query.filter(DiagnosticRequest.status == status_filter)
    if priority:
        query = query.filter(DiagnosticRequest.priority == priority)
    return query.all()


@router.get("/requests/{id}", response_model=DiagnosticRequestOut)
def get_diagnostic_request(id: str, db: Session = Depends(get_db)):
    """Retrieve details for a specific diagnostic request."""
    req = (
        db.query(DiagnosticRequest)
        .options(
            joinedload(DiagnosticRequest.facility),
            joinedload(DiagnosticRequest.patient),
        )
        .filter(DiagnosticRequest.id == id)
        .first()
    )
    if not req:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Diagnostic request '{id}' not found.",
        )
    return req


@router.post("/requests", response_model=DiagnosticRequestOut, status_code=status.HTTP_201_CREATED)
def create_diagnostic_request(
    payload: DiagnosticRequestCreate,
    db: Session = Depends(get_db),
):
    """Create a diagnostic request linked to a clinical referral.

    Idempotent: If client provides an event_id that was already processed, returns the existing record.
    Appends a DiagnosticScheduled event to the referral timeline.
    """
    # 1. Idempotency check
    if payload.event_id:
        existing = (
            db.query(DiagnosticRequest)
            .filter(DiagnosticRequest.client_event_id == payload.event_id)
            .first()
        )
        if existing:
            return existing

    # 2. Validate referral
    referral = db.query(Referral).filter(Referral.id == payload.referral_id).first()
    if not referral:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Referral '{payload.referral_id}' not found.",
        )
    if referral.status == "cancelled":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot create diagnostic request for a cancelled referral.",
        )

    # 3. Validate performing facility
    facility = db.query(Facility).filter(Facility.id == payload.facility_id).first()
    if not facility:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Performing facility '{payload.facility_id}' not found.",
        )

    # 4. Create request
    now = _utcnow()
    initial_status = "scheduled" if payload.scheduled_date else "requested"
    client_event_id = payload.event_id or str(uuid.uuid4())

    diag_req = DiagnosticRequest(
        id=str(uuid.uuid4()),
        referral_id=referral.id,
        patient_id=referral.patient_id,
        facility_id=facility.id,
        service_code=payload.service_code.strip(),
        service_name=payload.service_name.strip(),
        category=payload.category,
        clinical_indication=payload.clinical_indication.strip(),
        priority=payload.priority,
        status=initial_status,
        scheduled_date=payload.scheduled_date.strip() if payload.scheduled_date else None,
        notes=payload.notes.strip() if payload.notes else None,
        requesting_actor=payload.requesting_actor.strip() if payload.requesting_actor else "Frontline Healthcare Team",
        client_event_id=client_event_id,
        synthetic="true",
        created_at=now,
        updated_at=now,
    )
    db.add(diag_req)
    db.flush()

    # 5. Append ReferralEvent
    seq = _next_sequence(db, referral.id)
    sched_info = f" (Scheduled: {payload.scheduled_date})" if payload.scheduled_date else " (Awaiting slot)"
    description = (
        f"Diagnostic service '{payload.service_name}' requested at {facility.name}{sched_info}. "
        f"Indication: {payload.clinical_indication.strip()}"
    )

    timeline_event = ReferralEvent(
        referral_id=referral.id,
        event_id=client_event_id,
        event_type="DiagnosticScheduled",
        description=description,
        device_timestamp=now,
        server_timestamp=now,
        server_sequence=seq,
    )
    db.add(timeline_event)
    db.commit()

    # Reload with relationships
    return (
        db.query(DiagnosticRequest)
        .options(
            joinedload(DiagnosticRequest.facility),
            joinedload(DiagnosticRequest.patient),
        )
        .filter(DiagnosticRequest.id == diag_req.id)
        .first()
    )


@router.patch("/requests/{id}/schedule", response_model=DiagnosticRequestOut)
def schedule_diagnostic_request(
    id: str,
    payload: DiagnosticScheduleRequest,
    db: Session = Depends(get_db),
):
    """Transition a diagnostic request from requested to scheduled."""
    req = db.query(DiagnosticRequest).filter(DiagnosticRequest.id == id).first()
    if not req:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Diagnostic request '{id}' not found.",
        )

    if req.status in ("completed", "cancelled"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot schedule diagnostic request currently in '{req.status}' status.",
        )

    now = _utcnow()
    req.scheduled_date = payload.scheduled_date.strip()
    if payload.notes:
        req.notes = f"{req.notes}\n{payload.notes.strip()}" if req.notes else payload.notes.strip()
    req.status = "scheduled"
    req.updated_at = now

    # Append timeline event
    event_id = payload.event_id or str(uuid.uuid4())
    # Deduplicate timeline event if retried
    existing_event = db.query(ReferralEvent).filter(ReferralEvent.event_id == event_id).first()
    if not existing_event:
        seq = _next_sequence(db, req.referral_id)
        desc = (
            f"Diagnostic '{req.service_name}' confirmed for date: {payload.scheduled_date.strip()} "
            f"by {payload.actor_name or 'Diagnostic Desk'}."
        )
        db.add(
            ReferralEvent(
                referral_id=req.referral_id,
                event_id=event_id,
                event_type="DiagnosticScheduled",
                description=desc,
                device_timestamp=now,
                server_timestamp=now,
                server_sequence=seq,
            )
        )

    db.commit()
    return (
        db.query(DiagnosticRequest)
        .options(
            joinedload(DiagnosticRequest.facility),
            joinedload(DiagnosticRequest.patient),
        )
        .filter(DiagnosticRequest.id == req.id)
        .first()
    )


@router.post("/requests/{id}/results", response_model=DiagnosticRequestOut)
def record_diagnostic_results(
    id: str,
    payload: DiagnosticResultCreate,
    db: Session = Depends(get_db),
):
    """Record completion and observational findings metadata for a diagnostic service.

    Transitions request status to 'completed'.
    Strict constraint: Observational findings only; no autonomous clinical interpretation.
    Appends a DiagnosticResult event to the referral timeline.
    """
    req = db.query(DiagnosticRequest).filter(DiagnosticRequest.id == id).first()
    if not req:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Diagnostic request '{id}' not found.",
        )

    if req.status == "completed":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Diagnostic request is already completed.",
        )
    if req.status == "cancelled":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot record results for a cancelled diagnostic request.",
        )

    now = _utcnow()
    doc_id = payload.document_reference_id or f"SYN-DOC-DIAG-{uuid.uuid4().hex[:6].upper()}"

    req.result_summary = payload.result_summary.strip()
    req.performing_technician_or_lab = payload.performing_technician_or_lab.strip()
    req.document_reference_id = doc_id
    req.completed_at = now
    req.status = "completed"
    req.updated_at = now
    if payload.notes:
        req.notes = f"{req.notes}\n{payload.notes.strip()}" if req.notes else payload.notes.strip()

    # Append DiagnosticResult event to referral audit timeline
    event_id = payload.event_id or str(uuid.uuid4())
    existing_event = db.query(ReferralEvent).filter(ReferralEvent.event_id == event_id).first()
    if not existing_event:
        seq = _next_sequence(db, req.referral_id)
        desc = (
            f"Diagnostic completed: '{req.service_name}' by {payload.performing_technician_or_lab.strip()}. "
            f"Report Ref: {doc_id}. Findings: {payload.result_summary.strip()}"
        )
        db.add(
            ReferralEvent(
                referral_id=req.referral_id,
                event_id=event_id,
                event_type="DiagnosticResult",
                description=desc,
                device_timestamp=now,
                server_timestamp=now,
                server_sequence=seq,
            )
        )

    db.commit()
    return (
        db.query(DiagnosticRequest)
        .options(
            joinedload(DiagnosticRequest.facility),
            joinedload(DiagnosticRequest.patient),
        )
        .filter(DiagnosticRequest.id == req.id)
        .first()
    )


@router.post("/requests/{id}/cancel", response_model=DiagnosticRequestOut)
def cancel_diagnostic_request(
    id: str,
    reason: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    """Cancel a pending diagnostic request."""
    req = db.query(DiagnosticRequest).filter(DiagnosticRequest.id == id).first()
    if not req:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Diagnostic request '{id}' not found.",
        )

    if req.status in ("completed", "cancelled"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot cancel a diagnostic request currently in '{req.status}' status.",
        )

    now = _utcnow()
    req.status = "cancelled"
    req.updated_at = now
    if reason:
        req.notes = f"{req.notes}\nCancellation reason: {reason.strip()}" if req.notes else f"Cancellation reason: {reason.strip()}"

    db.commit()
    return (
        db.query(DiagnosticRequest)
        .options(
            joinedload(DiagnosticRequest.facility),
            joinedload(DiagnosticRequest.patient),
        )
        .filter(DiagnosticRequest.id == req.id)
        .first()
    )
