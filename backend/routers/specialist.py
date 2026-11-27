"""Specialist Feedback API Router (Stage 5).

Handles specialist queue querying, clinical review context retrieval,
structured feedback recording, and clarification requests.
"""

import uuid
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, joinedload

from database import get_db
from models import Facility, Referral, ReferralEvent, SpecialistResponse
from schemas import (
    ReferralDetail,
    SpecialistResponseCreate,
    SpecialistResponseOut,
)

router = APIRouter(prefix="/api/specialist", tags=["specialist"])


def _next_sequence(db: Session) -> int:
    """Return the next monotonic server sequence number for referral events."""
    max_seq = (
        db.query(ReferralEvent.server_sequence)
        .order_by(ReferralEvent.server_sequence.desc())
        .first()
    )
    return (max_seq[0] or 0) + 1 if max_seq and max_seq[0] is not None else 1


@router.get("/queue", response_model=list[ReferralDetail])
def list_specialist_queue(
    filter_status: Optional[str] = None,
    priority: Optional[str] = None,
    destination_facility_id: Optional[str] = None,
    db: Session = Depends(get_db),
):
    """List referrals awaiting specialist review or clarification.

    By default returns referrals in 'awaiting_feedback' or 'clarification_needed'.
    """
    q = (
        db.query(Referral)
        .options(
            joinedload(Referral.patient),
            joinedload(Referral.source_facility),
            joinedload(Referral.destination_facility),
            joinedload(Referral.specialist_responses),
        )
    )

    if filter_status and filter_status != "all":
        q = q.filter(Referral.status == filter_status)
    elif not filter_status or filter_status == "active":
        q = q.filter(Referral.status.in_(["awaiting_feedback", "clarification_needed"]))

    if priority:
        q = q.filter(Referral.priority == priority)
    if destination_facility_id:
        q = q.filter(Referral.destination_facility_id == destination_facility_id)

    # Order by emergency first, then urgent, then routine, then created_at desc
    results = q.all()
    priority_order = {"emergency": 0, "urgent": 1, "routine": 2}
    return sorted(
        results,
        key=lambda r: (priority_order.get(r.priority, 3), r.created_at or datetime.min),
    )


@router.get("/referrals/{id}", response_model=ReferralDetail)
def get_specialist_review_context(id: str, db: Session = Depends(get_db)):
    """Retrieve complete clinical and operational review context for a referral."""
    referral = (
        db.query(Referral)
        .options(
            joinedload(Referral.patient),
            joinedload(Referral.source_facility),
            joinedload(Referral.destination_facility),
            joinedload(Referral.specialist_responses),
        )
        .filter(Referral.id == id)
        .first()
    )
    if not referral:
        raise HTTPException(status_code=404, detail="Referral not found")
    return referral


@router.post("/referrals/{id}/responses", response_model=SpecialistResponseOut, status_code=201)
def submit_specialist_response(
    id: str,
    body: SpecialistResponseCreate,
    db: Session = Depends(get_db),
):
    """Submit structured specialist feedback or clarification request.

    - Validates referral eligibility (must be in 'awaiting_feedback', 'clarification_needed', or 'attended').
    - Persists distinct SpecialistResponse entity.
    - Appends corresponding ReferralEvent ('SpecialistFeedback' or 'ClarificationRequest').
    - Transitions referral status appropriately without premature completion.
    - Idempotent: safe against duplicate client retries using client event_id.
    """
    referral = db.query(Referral).filter(Referral.id == id).first()
    if not referral:
        raise HTTPException(status_code=404, detail="Referral not found")

    # Idempotent check
    if body.event_id:
        existing_event = (
            db.query(ReferralEvent).filter(ReferralEvent.event_id == body.event_id).first()
        )
        if existing_event:
            if existing_event.referral_id == referral.id:
                # Return existing response
                existing_resp = (
                    db.query(SpecialistResponse)
                    .filter(SpecialistResponse.referral_id == id)
                    .order_by(SpecialistResponse.created_at.desc())
                    .first()
                )
                if existing_resp:
                    return existing_resp
            else:
                raise HTTPException(
                    status_code=409,
                    detail=f"Event ID '{body.event_id}' already used for another referral.",
                )

    # State validation: cannot review referrals that are not yet at receiving facility or already cancelled
    eligible_statuses = ["awaiting_feedback", "clarification_needed", "feedback_received", "attended"]
    if referral.status not in eligible_statuses:
        raise HTTPException(
            status_code=400,
            detail=(
                f"Cannot submit specialist feedback for referral in status '{referral.status}'. "
                "Referral must have reached receiving facility triage (awaiting_feedback or attended)."
            ),
        )

    # Nuance validation: if clarification_needed, questions or content must be provided
    if body.response_type == "clarification_needed":
        if not body.clarification_questions and len(body.content.strip()) < 5:
            raise HTTPException(
                status_code=400,
                detail="Clarification questions or specific information requests must be provided.",
            )

    # Validate redirect facility if provided
    redir_fac_name = ""
    if body.response_type == "redirected":
        if body.redirect_facility_id:
            redir_fac = (
                db.query(Facility).filter(Facility.id == body.redirect_facility_id).first()
            )
            if not redir_fac:
                raise HTTPException(
                    status_code=404,
                    detail=f"Target redirect facility '{body.redirect_facility_id}' not found",
                )
            redir_fac_name = f" to {redir_fac.name}"

    now = datetime.now(timezone.utc)
    event_id = body.event_id or str(uuid.uuid4())
    spec_name = body.specialist_name or "Specialist Consultant"

    # 1. Create and persist SpecialistResponse entity
    response_record = SpecialistResponse(
        referral_id=referral.id,
        specialist_id=body.specialist_id or "SPEC-01",
        specialist_name=spec_name,
        specialty=body.specialty or "Internal Medicine",
        response_type=body.response_type,
        content=body.content.strip(),
        recommendations=body.recommendations.strip() if body.recommendations else None,
        clarification_questions=(
            body.clarification_questions.strip() if body.clarification_questions else None
        ),
        in_person_urgency=body.in_person_urgency,
        redirect_facility_id=body.redirect_facility_id,
        synthetic="true",
        created_at=now,
    )
    db.add(response_record)

    # 2. Update Referral Lifecycle status
    if body.response_type == "clarification_needed":
        referral.status = "clarification_needed"
        event_type = "ClarificationRequest"
        desc = f"Specialist requested clinical clarification ({spec_name}): {body.content.strip()}"
        if body.clarification_questions:
            desc += f" Questions: {body.clarification_questions.strip()}"
    else:
        # Guidance, in-person evaluation, redirection, or unable-to-review
        referral.status = "feedback_received"
        event_type = "SpecialistFeedback"

        type_labels = {
            "guidance": "Clinical guidance recorded",
            "in_person_recommended": f"In-person evaluation recommended ({body.in_person_urgency or 'routine'})",
            "redirected": f"Specialist recommended facility redirection{redir_fac_name}",
            "unable_to_review": "Specialist unable to review referral",
        }
        label = type_labels.get(body.response_type, "Specialist review recorded")
        desc = f"{label} ({spec_name}): {body.content.strip()}"

    if body.recommendations:
        desc += f" | Follow-up Recommendation: {body.recommendations.strip()}"

    referral.updated_at = now

    # 3. Append immutable ReferralEvent
    event = ReferralEvent(
        referral_id=referral.id,
        event_id=event_id,
        event_type=event_type,
        description=desc,
        device_timestamp=now,
        server_timestamp=now,
        server_sequence=_next_sequence(db),
    )
    db.add(event)
    db.flush()

    return (
        db.query(SpecialistResponse)
        .options(joinedload(SpecialistResponse.redirect_facility))
        .filter(SpecialistResponse.id == response_record.id)
        .first()
    )


@router.get("/referrals/{id}/responses", response_model=list[SpecialistResponseOut])
def list_specialist_responses(id: str, db: Session = Depends(get_db)):
    """Retrieve all chronological specialist responses recorded for a referral."""
    referral = db.query(Referral).filter(Referral.id == id).first()
    if not referral:
        raise HTTPException(status_code=404, detail="Referral not found")

    return (
        db.query(SpecialistResponse)
        .options(joinedload(SpecialistResponse.redirect_facility))
        .filter(SpecialistResponse.referral_id == id)
        .order_by(SpecialistResponse.created_at.asc())
        .all()
    )
