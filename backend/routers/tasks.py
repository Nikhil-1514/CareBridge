"""CareBridge backend – Follow-up & Care Coordination Tasks router (Stage 8).

Handles task creation, assignment, lifecycle state transitions, referral timeline
integration, and summary statistics. All data is synthetic.
"""

import uuid
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, joinedload

from database import get_db
from models import (
    FollowUpTask,
    Patient,
    Referral,
    ReferralEvent,
    TASK_STATUSES,
    TASK_PRIORITIES,
    TASK_TYPES,
    TASK_ACTOR_ROLES,
)
from schemas import (
    FollowUpTaskCreate,
    FollowUpTaskOut,
    FollowUpTaskStatusUpdate,
    FollowUpTaskUpdate,
    TaskStatsOut,
)

router = APIRouter(prefix="/api/tasks", tags=["Tasks"])


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _append_timeline_event(
    db: Session,
    referral_id: str,
    event_id: str,
    event_type: str,
    description: str,
) -> ReferralEvent:
    """Helper to append an immutable event with strictly ordered server sequence."""
    last_seq = (
        db.query(ReferralEvent.server_sequence)
        .filter(ReferralEvent.referral_id == referral_id)
        .order_by(ReferralEvent.server_sequence.desc())
        .first()
    )
    next_seq = (last_seq[0] + 1) if (last_seq and last_seq[0] is not None) else 1

    event = ReferralEvent(
        referral_id=referral_id,
        event_id=event_id,
        event_type=event_type,
        description=description,
        device_timestamp=_utcnow(),
        server_timestamp=_utcnow(),
        server_sequence=next_seq,
    )
    db.add(event)
    return event


# ---------------------------------------------------------------------------
# 1. Statistics
# ---------------------------------------------------------------------------
@router.get("/stats", response_model=TaskStatsOut)
def get_task_stats(db: Session = Depends(get_db)):
    """Summary counts of follow-up tasks including overdue items."""
    tasks = db.query(FollowUpTask).all()
    today_str = _utcnow().strftime("%Y-%m-%d")

    total = len(tasks)
    open_count = sum(1 for t in tasks if t.status == "open")
    in_progress = sum(1 for t in tasks if t.status == "in_progress")
    completed = sum(1 for t in tasks if t.status == "completed")
    cancelled = sum(1 for t in tasks if t.status == "cancelled")
    urgent_or_emergency = sum(
        1 for t in tasks if t.priority in ("urgent", "emergency") and t.status in ("open", "in_progress")
    )

    overdue = 0
    for t in tasks:
        if t.status in ("open", "in_progress") and t.due_date:
            # Check if due_date is earlier than today (either YYYY-MM-DD or ISO timestamp)
            due_part = t.due_date[:10]
            if due_part < today_str:
                overdue += 1

    return TaskStatsOut(
        total=total,
        open=open_count,
        in_progress=in_progress,
        completed=completed,
        cancelled=cancelled,
        overdue=overdue,
        urgent_or_emergency=urgent_or_emergency,
    )


# ---------------------------------------------------------------------------
# 2. List & Query Tasks
# ---------------------------------------------------------------------------
@router.get("", response_model=list[FollowUpTaskOut])
def list_tasks(
    referral_id: Optional[str] = None,
    patient_id: Optional[str] = None,
    status_filter: Optional[str] = Query(None, alias="status"),
    priority: Optional[str] = None,
    assigned_actor_role: Optional[str] = None,
    task_type: Optional[str] = None,
    search: Optional[str] = None,
    db: Session = Depends(get_db),
):
    """List follow-up coordination tasks with optional filters."""
    query = (
        db.query(FollowUpTask)
        .options(
            joinedload(FollowUpTask.patient),
            joinedload(FollowUpTask.referral),
        )
        .order_by(FollowUpTask.created_at.desc())
    )

    if referral_id:
        query = query.filter(FollowUpTask.referral_id == referral_id)
    if patient_id:
        query = query.filter(FollowUpTask.patient_id == patient_id)
    if status_filter:
        query = query.filter(FollowUpTask.status == status_filter)
    if priority:
        query = query.filter(FollowUpTask.priority == priority)
    if assigned_actor_role:
        query = query.filter(FollowUpTask.assigned_actor_role == assigned_actor_role)
    if task_type:
        query = query.filter(FollowUpTask.task_type == task_type)

    tasks = query.all()

    if search:
        s = search.lower().strip()
        tasks = [
            t for t in tasks
            if (t.title and s in t.title.lower())
            or (t.description and s in t.description.lower())
            or (t.assigned_actor_name and s in t.assigned_actor_name.lower())
            or (t.patient and s in t.patient.name.lower())
            or (t.patient and s in t.patient.synthetic_id.lower())
        ]

    return tasks


# ---------------------------------------------------------------------------
# 3. Create Task
# ---------------------------------------------------------------------------
@router.post("", response_model=FollowUpTaskOut, status_code=status.HTTP_201_CREATED)
def create_task(payload: FollowUpTaskCreate, db: Session = Depends(get_db)):
    """Create a new follow-up coordination task linked to a referral.

    Idempotent: If an event_id was previously submitted, returns the existing task.
    Appends a FollowUpTask event to the referral timeline.
    """
    # 1. Idempotent check
    if payload.event_id:
        existing = (
            db.query(FollowUpTask)
            .filter(FollowUpTask.client_event_id == payload.event_id)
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
            detail="Cannot create a follow-up task for a cancelled referral.",
        )

    # 3. Instantiate task
    now = _utcnow()
    client_event_id = payload.event_id or str(uuid.uuid4())
    task = FollowUpTask(
        id=str(uuid.uuid4()),
        referral_id=referral.id,
        patient_id=referral.patient_id,
        title=payload.title.strip(),
        description=payload.description.strip() if payload.description else None,
        task_type=payload.task_type,
        priority=payload.priority,
        status="open",
        assigned_actor_role=payload.assigned_actor_role,
        assigned_actor_name=payload.assigned_actor_name.strip() if payload.assigned_actor_name else None,
        due_date=payload.due_date.strip() if payload.due_date else None,
        client_event_id=client_event_id,
        synthetic="true",
        created_at=now,
        updated_at=now,
    )
    db.add(task)
    db.flush()

    # 4. Append FollowUpTask timeline event
    role_label = payload.assigned_actor_name or payload.assigned_actor_role
    _append_timeline_event(
        db=db,
        referral_id=referral.id,
        event_id=client_event_id,
        event_type="FollowUpTask",
        description=f"Follow-up task created: '{task.title}' assigned to {role_label} ({task.priority} priority)",
    )

    db.commit()
    db.refresh(task)
    return task


# ---------------------------------------------------------------------------
# 4. Get Task by ID
# ---------------------------------------------------------------------------
@router.get("/{task_id}", response_model=FollowUpTaskOut)
def get_task(task_id: str, db: Session = Depends(get_db)):
    """Retrieve detailed task record by ID."""
    task = (
        db.query(FollowUpTask)
        .options(
            joinedload(FollowUpTask.patient),
            joinedload(FollowUpTask.referral),
        )
        .filter(FollowUpTask.id == task_id)
        .first()
    )
    if not task:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Task '{task_id}' not found.",
        )
    return task


# ---------------------------------------------------------------------------
# 5. Update Task / State Transitions
# ---------------------------------------------------------------------------
VALID_TRANSITIONS = {
    "open": {"open", "in_progress", "completed", "cancelled"},
    "in_progress": {"open", "in_progress", "completed", "cancelled"},
    "completed": {"completed"},  # Terminal state
    "cancelled": {"cancelled"},  # Terminal state
}


@router.patch("/{task_id}", response_model=FollowUpTaskOut)
def update_task(task_id: str, payload: FollowUpTaskUpdate, db: Session = Depends(get_db)):
    """Update task fields and validate status transitions."""
    task = db.query(FollowUpTask).filter(FollowUpTask.id == task_id).first()
    if not task:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Task '{task_id}' not found.",
        )

    # Validate state transition if status is being updated
    if payload.status and payload.status != task.status:
        allowed = VALID_TRANSITIONS.get(task.status, set())
        if payload.status not in allowed:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid task status transition from '{task.status}' to '{payload.status}'. Terminal states cannot be changed.",
            )

        old_status = task.status
        task.status = payload.status

        # Transitioning to completed
        if payload.status == "completed":
            task.completed_at = _utcnow()
            task.completed_by = payload.completed_by.strip() if payload.completed_by else "Frontline Healthcare Worker"
            if payload.completion_notes:
                task.completion_notes = payload.completion_notes.strip()

            # Append TaskCompleted timeline event
            event_id = payload.event_id or str(uuid.uuid4())
            _append_timeline_event(
                db=db,
                referral_id=task.referral_id,
                event_id=event_id,
                event_type="TaskCompleted",
                description=f"Follow-up task completed: '{task.title}' by {task.completed_by}",
            )

        # Transitioning to cancelled
        elif payload.status == "cancelled":
            if payload.completion_notes:
                task.completion_notes = payload.completion_notes.strip()

    # Update other mutable fields
    if payload.title is not None:
        task.title = payload.title.strip()
    if payload.description is not None:
        task.description = payload.description.strip() if payload.description else None
    if payload.task_type is not None:
        task.task_type = payload.task_type
    if payload.priority is not None:
        task.priority = payload.priority
    if payload.assigned_actor_role is not None:
        task.assigned_actor_role = payload.assigned_actor_role
    if payload.assigned_actor_name is not None:
        task.assigned_actor_name = payload.assigned_actor_name.strip() if payload.assigned_actor_name else None
    if payload.due_date is not None:
        task.due_date = payload.due_date.strip() if payload.due_date else None
    if payload.completion_notes is not None and task.status != "completed":
        task.completion_notes = payload.completion_notes.strip() if payload.completion_notes else None

    task.updated_at = _utcnow()
    db.commit()
    db.refresh(task)
    return task


# ---------------------------------------------------------------------------
# 6. Convenience Actions: Complete & Cancel
# ---------------------------------------------------------------------------
@router.post("/{task_id}/complete", response_model=FollowUpTaskOut)
def complete_task(
    task_id: str,
    payload: FollowUpTaskStatusUpdate,
    db: Session = Depends(get_db),
):
    """Mark a task as completed with optional notes and actor name."""
    update_payload = FollowUpTaskUpdate(
        status="completed",
        completion_notes=payload.completion_notes,
        completed_by=payload.completed_by,
        event_id=payload.event_id,
    )
    return update_task(task_id, update_payload, db)


@router.post("/{task_id}/cancel", response_model=FollowUpTaskOut)
def cancel_task(
    task_id: str,
    payload: FollowUpTaskStatusUpdate,
    db: Session = Depends(get_db),
):
    """Cancel a follow-up task with cancellation rationale."""
    update_payload = FollowUpTaskUpdate(
        status="cancelled",
        completion_notes=payload.completion_notes,
        completed_by=payload.completed_by,
        event_id=payload.event_id,
    )
    return update_task(task_id, update_payload, db)
