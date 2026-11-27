"""Referral API router.

Handles referral creation, querying, receiving facility workflow
(acknowledgement, attendance, and operational disposition), and the
append-only event timeline audit trail.
"""

import uuid
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, joinedload

from database import get_db
from models import Patient, Facility, Referral, ReferralEvent, FollowUpTask
from schemas import (
    ReferralCreate,
    ReferralOut,
    ReferralDetail,
    ReferralEventOut,
    ReferralAcknowledgeRequest,
    ReferralAttendanceRequest,
    ReferralDispositionRequest,
    SyncBatchRequest,
    SyncBatchResponse,
    SyncItemResult,
    FollowUpTaskOut,
    FollowUpTaskCreate,
)

router = APIRouter(prefix="/api/referrals", tags=["referrals"])


def _next_sequence(db: Session) -> int:
    """Return the next monotonic server sequence number for referral events."""
    max_seq = (
        db.query(ReferralEvent.server_sequence)
        .order_by(ReferralEvent.server_sequence.desc())
        .first()
    )
    return (max_seq[0] or 0) + 1 if max_seq and max_seq[0] is not None else 1


@router.get("", response_model=list[ReferralOut])
def list_referrals(
    status: Optional[str] = None,
    priority: Optional[str] = None,
    patient_id: Optional[str] = None,
    destination_facility_id: Optional[str] = None,
    db: Session = Depends(get_db),
):
    """List referrals with optional filtering by status, priority, patient, or destination."""
    q = db.query(Referral)
    if status:
        q = q.filter(Referral.status == status)
    if priority:
        q = q.filter(Referral.priority == priority)
    if patient_id:
        q = q.filter(Referral.patient_id == patient_id)
    if destination_facility_id:
        q = q.filter(Referral.destination_facility_id == destination_facility_id)
    return q.order_by(Referral.created_at.desc()).all()


@router.get("/{id}", response_model=ReferralDetail)
def get_referral(id: str, db: Session = Depends(get_db)):
    """Retrieve a single referral along with patient, facility, and specialist response details."""
    referral = (
        db.query(Referral)
        .options(
            joinedload(Referral.patient),
            joinedload(Referral.source_facility),
            joinedload(Referral.destination_facility),
            joinedload(Referral.specialist_responses),
            joinedload(Referral.diagnostic_requests),
            joinedload(Referral.tasks),
        )
        .filter(Referral.id == id)
        .first()
    )
    if not referral:
        raise HTTPException(status_code=404, detail="Referral not found")
    return referral


@router.post("", response_model=ReferralDetail, status_code=201)
def create_referral(body: ReferralCreate, db: Session = Depends(get_db)):
    """Create a new referral and record its initial ReferralCreated event atomically.

    Idempotent: If an event with the supplied event_id already exists, returns the
    associated existing referral rather than creating a duplicate.
    """
    # 1. Validate patient exists
    patient = (
        db.query(Patient)
        .filter((Patient.id == body.patient_id) | (Patient.synthetic_id == body.patient_id))
        .first()
    )
    if not patient:
        raise HTTPException(
            status_code=404, detail=f"Patient '{body.patient_id}' not found"
        )

    # 2. Validate source facility exists
    source_facility = (
        db.query(Facility).filter(Facility.id == body.source_facility_id).first()
    )
    if not source_facility:
        raise HTTPException(
            status_code=404,
            detail=f"Source facility '{body.source_facility_id}' not found",
        )

    # 3. Validate destination facility exists
    dest_facility = (
        db.query(Facility).filter(Facility.id == body.destination_facility_id).first()
    )
    if not dest_facility:
        raise HTTPException(
            status_code=404,
            detail=f"Destination facility '{body.destination_facility_id}' not found",
        )

    # 4. Source and destination must not be identical
    if source_facility.id == dest_facility.id:
        raise HTTPException(
            status_code=400,
            detail="Source and destination facilities must be different",
        )

    now = datetime.now(timezone.utc)
    event_id = body.event_id or str(uuid.uuid4())

    # 5a. Idempotent check: if body.id already exists, return existing referral
    if body.id:
        existing_by_id = (
            db.query(Referral)
            .options(
                joinedload(Referral.patient),
                joinedload(Referral.source_facility),
                joinedload(Referral.destination_facility),
            )
            .filter(Referral.id == body.id)
            .first()
        )
        if existing_by_id:
            return existing_by_id

    # 5b. Idempotent check: if event_id already exists, return existing referral
    existing_event = (
        db.query(ReferralEvent).filter(ReferralEvent.event_id == event_id).first()
    )
    if existing_event:
        existing_referral = (
            db.query(Referral)
            .options(
                joinedload(Referral.patient),
                joinedload(Referral.source_facility),
                joinedload(Referral.destination_facility),
            )
            .filter(Referral.id == existing_event.referral_id)
            .first()
        )
        if existing_referral:
            return existing_referral

    # 6. Create referral and initial event in a single atomic database transaction
    referral_id = body.id or str(uuid.uuid4())

    referral = Referral(
        id=referral_id,
        patient_id=patient.id,  # Normalize to patient UUID
        source_facility_id=source_facility.id,
        destination_facility_id=dest_facility.id,
        reason=body.reason.strip(),
        priority=body.priority,
        status="created",
        synthetic="true",
        created_at=now,
        updated_at=now,
    )

    event = ReferralEvent(
        referral_id=referral_id,
        event_id=event_id,
        event_type="ReferralCreated",
        description=f"Referral initiated: {body.reason.strip()}",
        device_timestamp=body.device_timestamp or now,
        server_timestamp=now,
        server_sequence=_next_sequence(db),
    )

    db.add(referral)
    db.add(event)
    db.flush()

    return (
        db.query(Referral)
        .options(
            joinedload(Referral.patient),
            joinedload(Referral.source_facility),
            joinedload(Referral.destination_facility),
        )
        .filter(Referral.id == referral_id)
        .first()
    )


# ---------------------------------------------------------------------------
# Stage 7: Offline-First Synchronization Endpoint
# ---------------------------------------------------------------------------

@router.post("/sync", response_model=SyncBatchResponse)
def sync_referrals_batch(batch: SyncBatchRequest, db: Session = Depends(get_db)):
    """Process an offline batch synchronization of queued referrals.

    Idempotent and retry-safe:
    - Items with existing event_id or referral id return status='duplicate' with existing record.
    - Server validation failures return status='error' with details without failing the whole batch.
    - Successfully processed items return status='synced'.
    """
    sync_id = batch.sync_id or str(uuid.uuid4())
    results: list[SyncItemResult] = []
    synced_count = 0
    failed_count = 0

    for item in batch.items:
        payload = item.payload
        event_id = item.event_id or payload.event_id or str(uuid.uuid4())
        client_ref_id = item.client_referral_id or payload.id

        # 1. Check if event_id already exists (deduplication)
        existing_event = (
            db.query(ReferralEvent).filter(ReferralEvent.event_id == event_id).first()
        )
        if existing_event:
            existing_ref = (
                db.query(Referral)
                .options(
                    joinedload(Referral.patient),
                    joinedload(Referral.source_facility),
                    joinedload(Referral.destination_facility),
                )
                .filter(Referral.id == existing_event.referral_id)
                .first()
            )
            results.append(
                SyncItemResult(
                    event_id=event_id,
                    client_referral_id=client_ref_id,
                    server_referral_id=existing_ref.id if existing_ref else None,
                    status="duplicate",
                    detail="Event already synced previously (idempotent duplicate).",
                    referral=existing_ref,
                )
            )
            continue

        # 2. Check if referral id already exists
        if client_ref_id:
            existing_by_id = (
                db.query(Referral)
                .options(
                    joinedload(Referral.patient),
                    joinedload(Referral.source_facility),
                    joinedload(Referral.destination_facility),
                )
                .filter(Referral.id == client_ref_id)
                .first()
            )
            if existing_by_id:
                results.append(
                    SyncItemResult(
                        event_id=event_id,
                        client_referral_id=client_ref_id,
                        server_referral_id=existing_by_id.id,
                        status="duplicate",
                        detail="Referral ID already exists on server.",
                        referral=existing_by_id,
                    )
                )
                continue

        # 3. Validation
        patient = (
            db.query(Patient)
            .filter((Patient.id == payload.patient_id) | (Patient.synthetic_id == payload.patient_id))
            .first()
        )
        if not patient:
            failed_count += 1
            results.append(
                SyncItemResult(
                    event_id=event_id,
                    client_referral_id=client_ref_id,
                    status="error",
                    detail=f"Patient '{payload.patient_id}' not found.",
                )
            )
            continue

        source_fac = db.query(Facility).filter(Facility.id == payload.source_facility_id).first()
        if not source_fac:
            failed_count += 1
            results.append(
                SyncItemResult(
                    event_id=event_id,
                    client_referral_id=client_ref_id,
                    status="error",
                    detail=f"Source facility '{payload.source_facility_id}' not found.",
                )
            )
            continue

        dest_fac = db.query(Facility).filter(Facility.id == payload.destination_facility_id).first()
        if not dest_fac:
            failed_count += 1
            results.append(
                SyncItemResult(
                    event_id=event_id,
                    client_referral_id=client_ref_id,
                    status="error",
                    detail=f"Destination facility '{payload.destination_facility_id}' not found.",
                )
            )
            continue

        if source_fac.id == dest_fac.id:
            failed_count += 1
            results.append(
                SyncItemResult(
                    event_id=event_id,
                    client_referral_id=client_ref_id,
                    status="error",
                    detail="Source and destination facilities must be different.",
                )
            )
            continue

        # 4. Safe creation
        now = datetime.now(timezone.utc)
        ref_id = client_ref_id or str(uuid.uuid4())

        new_ref = Referral(
            id=ref_id,
            patient_id=patient.id,
            source_facility_id=source_fac.id,
            destination_facility_id=dest_fac.id,
            reason=payload.reason.strip(),
            priority=payload.priority,
            status="created",
            synthetic="true",
            created_at=now,
            updated_at=now,
        )
        new_event = ReferralEvent(
            referral_id=ref_id,
            event_id=event_id,
            event_type="ReferralCreated",
            description=f"Referral synced from offline capture: {payload.reason.strip()}",
            device_timestamp=payload.device_timestamp or item.client_timestamp or now,
            server_timestamp=now,
            server_sequence=_next_sequence(db),
        )
        db.add(new_ref)
        db.add(new_event)
        db.commit()

        # Reload referral detail
        ref_detail = (
            db.query(Referral)
            .options(
                joinedload(Referral.patient),
                joinedload(Referral.source_facility),
                joinedload(Referral.destination_facility),
            )
            .filter(Referral.id == ref_id)
            .first()
        )
        synced_count += 1
        results.append(
            SyncItemResult(
                event_id=event_id,
                client_referral_id=client_ref_id,
                server_referral_id=ref_id,
                status="synced",
                detail="Referral synchronized successfully.",
                referral=ref_detail,
            )
        )

    return SyncBatchResponse(
        sync_id=sync_id,
        processed_count=len(batch.items),
        synced_count=synced_count,
        failed_count=failed_count,
        results=results,
    )


# ---------------------------------------------------------------------------
# Stage 4: Receiving Facility Workflow Endpoints
# ---------------------------------------------------------------------------

@router.post("/{id}/acknowledge", response_model=ReferralDetail)
def acknowledge_referral(
    id: str,
    body: ReferralAcknowledgeRequest = ReferralAcknowledgeRequest(),
    db: Session = Depends(get_db),
):
    """Receiving facility acknowledges receipt of an incoming referral.

    Prevents invalid state transitions: Referral must be in 'created' or 'awaiting_ack'.
    Idempotent: If retry includes the same event_id, returns existing state without error.
    """
    referral = db.query(Referral).filter(Referral.id == id).first()
    if not referral:
        raise HTTPException(status_code=404, detail="Referral not found")

    # Idempotent retry check
    if body.event_id:
        existing_event = (
            db.query(ReferralEvent).filter(ReferralEvent.event_id == body.event_id).first()
        )
        if existing_event:
            if existing_event.referral_id == referral.id:
                return get_referral(id, db)
            raise HTTPException(
                status_code=409,
                detail=f"Event ID '{body.event_id}' already used for another referral.",
            )

    # State validation
    if referral.status not in ["created", "awaiting_ack"]:
        raise HTTPException(
            status_code=400,
            detail=(
                f"Cannot acknowledge referral in status '{referral.status}'. "
                "Only referrals in 'created' or 'awaiting_ack' status can be acknowledged."
            ),
        )

    now = datetime.now(timezone.utc)
    event_id = body.event_id or str(uuid.uuid4())
    notes_str = f" Notes: {body.notes.strip()}" if body.notes and body.notes.strip() else ""
    actor_str = f" by {body.actor_name}" if body.actor_name else ""

    referral.status = "acknowledged"
    referral.updated_at = now

    event = ReferralEvent(
        referral_id=referral.id,
        event_id=event_id,
        event_type="FacilityAcked",
        description=f"Referral receipt acknowledged by destination facility{actor_str}.{notes_str}",
        device_timestamp=now,
        server_timestamp=now,
        server_sequence=_next_sequence(db),
    )

    db.add(referral)
    db.add(event)
    db.flush()

    return get_referral(id, db)


@router.post("/{id}/attendance", response_model=ReferralDetail)
def record_attendance(
    id: str,
    body: ReferralAttendanceRequest,
    db: Session = Depends(get_db),
):
    """Receiving facility records whether the referred patient actually arrived.

    Does not treat acknowledgement as attendance.
    Referral must be in 'acknowledged' status.
    Prevents duplicate attendance recording.
    """
    referral = db.query(Referral).filter(Referral.id == id).first()
    if not referral:
        raise HTTPException(status_code=404, detail="Referral not found")

    # Idempotent retry check
    if body.event_id:
        existing_event = (
            db.query(ReferralEvent).filter(ReferralEvent.event_id == body.event_id).first()
        )
        if existing_event:
            if existing_event.referral_id == referral.id:
                return get_referral(id, db)
            raise HTTPException(
                status_code=409,
                detail=f"Event ID '{body.event_id}' already used for another referral.",
            )

    # Check if attendance was already recorded
    if referral.attendance_status is not None:
        raise HTTPException(
            status_code=400,
            detail=f"Attendance has already been recorded as '{referral.attendance_status}' for this referral.",
        )

    # State validation: Referral must have been acknowledged first
    if referral.status not in ["acknowledged"]:
        raise HTTPException(
            status_code=400,
            detail=(
                f"Cannot record attendance for referral in status '{referral.status}'. "
                "Referral must be acknowledged by receiving facility first."
            ),
        )

    now = datetime.now(timezone.utc)
    event_id = body.event_id or str(uuid.uuid4())
    notes_str = f" Notes: {body.notes.strip()}" if body.notes and body.notes.strip() else ""
    actor_str = f" by {body.actor_name}" if body.actor_name else ""
    attended_time = body.attended_at or now

    if body.attended:
        referral.attendance_status = "attended"
        referral.attended_at = attended_time
        referral.status = "attended"
        desc = f"Patient attendance confirmed at destination facility{actor_str}.{notes_str}"
    else:
        referral.attendance_status = "no_show"
        referral.attended_at = None
        referral.status = "did_not_attend"
        desc = f"Patient did not attend receiving facility (No-show){actor_str}.{notes_str}"

    referral.updated_at = now

    event = ReferralEvent(
        referral_id=referral.id,
        event_id=event_id,
        event_type="PatientAttended",
        description=desc,
        device_timestamp=now,
        server_timestamp=now,
        server_sequence=_next_sequence(db),
    )

    db.add(referral)
    db.add(event)
    db.flush()

    return get_referral(id, db)


@router.post("/{id}/disposition", response_model=ReferralDetail)
def record_disposition(
    id: str,
    body: ReferralDispositionRequest,
    db: Session = Depends(get_db),
):
    """Receiving facility records the operational disposition of the referral.

    Supported outcomes:
    - 'assessed': Patient assessed at receiving facility (transitions to awaiting_feedback)
    - 'redirected': Patient redirected to another facility (transitions to completed)
    - 'did_not_attend': Patient did not attend (transitions to cancelled)
    - 'unable_to_process': Referral unable to be processed, with reason (transitions to cancelled)
    """
    referral = db.query(Referral).filter(Referral.id == id).first()
    if not referral:
        raise HTTPException(status_code=404, detail="Referral not found")

    # Idempotent retry check
    if body.event_id:
        existing_event = (
            db.query(ReferralEvent).filter(ReferralEvent.event_id == body.event_id).first()
        )
        if existing_event:
            if existing_event.referral_id == referral.id:
                return get_referral(id, db)
            raise HTTPException(
                status_code=409,
                detail=f"Event ID '{body.event_id}' already used for another referral.",
            )

    # State validation: Finalized referrals cannot have new disposition recorded
    if referral.status in ["completed", "cancelled"]:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot record disposition on referral already finalized with status '{referral.status}'.",
        )

    # Validate logical preconditions for specific dispositions
    if body.disposition_type == "assessed":
        if referral.attendance_status != "attended":
            raise HTTPException(
                status_code=400,
                detail=(
                    "Patient attendance must be recorded as 'attended' before recording an "
                    "'assessed' disposition."
                ),
            )

    if body.disposition_type == "did_not_attend":
        if referral.attendance_status == "attended":
            raise HTTPException(
                status_code=400,
                detail="Conflict: Patient was already recorded as 'attended'. Cannot record 'did_not_attend' disposition.",
            )
        referral.attendance_status = "no_show"

    redirect_name_note = ""
    if body.disposition_type == "redirected":
        if body.redirect_facility_id:
            redir_fac = (
                db.query(Facility).filter(Facility.id == body.redirect_facility_id).first()
            )
            if not redir_fac:
                raise HTTPException(
                    status_code=404,
                    detail=f"Redirect facility '{body.redirect_facility_id}' not found",
                )
            redirect_name_note = f" to {redir_fac.name}"

    now = datetime.now(timezone.utc)
    event_id = body.event_id or str(uuid.uuid4())
    actor_str = f" by {body.actor_name}" if body.actor_name else ""

    disposition_map = {
        "assessed": {
            "status": "awaiting_feedback",  # Assessment complete, advances to specialist feedback loop
            "label": "Patient assessed at receiving facility",
        },
        "redirected": {
            "status": "completed",
            "label": f"Patient redirected{redirect_name_note}",
        },
        "did_not_attend": {
            "status": "cancelled",
            "label": "Patient did not attend receiving facility (Closed as No-Show)",
        },
        "unable_to_process": {
            "status": "cancelled",
            "label": "Referral unable to be processed",
        },
    }

    disp_info = disposition_map[body.disposition_type]
    referral.disposition = body.disposition_type
    referral.disposition_notes = body.notes.strip()
    referral.status = disp_info["status"]
    referral.updated_at = now

    event = ReferralEvent(
        referral_id=referral.id,
        event_id=event_id,
        event_type="OperationalDisposition",
        description=(
            f"Operational disposition recorded{actor_str}: {disp_info['label']}. "
            f"Reason/Notes: {body.notes.strip()}"
        ),
        device_timestamp=now,
        server_timestamp=now,
        server_sequence=_next_sequence(db),
    )

    db.add(referral)
    db.add(event)
    db.flush()

    return get_referral(id, db)


# ---------------------------------------------------------------------------
# Timeline
# ---------------------------------------------------------------------------

@router.get("/{id}/timeline", response_model=list[ReferralEventOut])
def referral_timeline(id: str, db: Session = Depends(get_db)):
    """Retrieve immutable chronological audit trail of events for a referral."""
    referral = db.query(Referral).filter(Referral.id == id).first()
    if not referral:
        raise HTTPException(status_code=404, detail="Referral not found")

    events = (
        db.query(ReferralEvent)
        .filter(ReferralEvent.referral_id == id)
        .order_by(ReferralEvent.server_sequence.asc())
        .all()
    )
    return events


# ---------------------------------------------------------------------------
# Referral Follow-Up Tasks (Stage 8)
# ---------------------------------------------------------------------------
@router.get("/{id}/tasks", response_model=list[FollowUpTaskOut])
def get_referral_tasks(id: str, db: Session = Depends(get_db)):
    """Retrieve all follow-up tasks linked to this referral."""
    referral = db.query(Referral).filter(Referral.id == id).first()
    if not referral:
        raise HTTPException(status_code=404, detail="Referral not found")

    tasks = (
        db.query(FollowUpTask)
        .options(
            joinedload(FollowUpTask.patient),
            joinedload(FollowUpTask.referral),
        )
        .filter(FollowUpTask.referral_id == id)
        .order_by(FollowUpTask.created_at.desc())
        .all()
    )
    return tasks


@router.post("/{id}/tasks", response_model=FollowUpTaskOut, status_code=201)
def create_referral_task(id: str, body: FollowUpTaskCreate, db: Session = Depends(get_db)):
    """Create a follow-up task directly on a specific referral."""
    body.referral_id = id
    from routers.tasks import create_task as create_task_endpoint
    return create_task_endpoint(body, db)

