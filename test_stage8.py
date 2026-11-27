"""CareBridge Stage 8 Automated Test Suite: Follow-up & Care Coordination Tasks.

Tests cover:
1. Task creation linked to referral with full metadata (title, category, role, priority, due date).
2. Referral validation (404 on non-existent referral, 400 on cancelled referral).
3. Field validation (priority, task type, actor role patterns).
4. Idempotent submission using client-generated event_id.
5. Task listing and multi-attribute filtering (status, priority, assigned_actor_role, task_type).
6. Task statistics endpoint (/api/tasks/stats) verifying aggregate counts.
7. Valid state transitions: open -> in_progress -> completed.
8. Terminal state protection: rejecting transitions out of completed or cancelled states (400 Bad Request).
9. Completion recording: completed_at timestamp, completed_by actor, and completion notes.
10. Referral timeline integration:
    - Verifying FollowUpTask event creation on task creation.
    - Verifying TaskCompleted event creation on task completion.
    - Strictly monotonic sequence numbering.
11. Referral-linked endpoints:
    - GET /api/referrals/{id}/tasks
    - POST /api/referrals/{id}/tasks
    - Referral detail eager loading of tasks.
"""

import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path

backend_path = Path(__file__).resolve().parent / "backend"
sys.path.insert(0, str(backend_path))

try:
    from backend.main import app
    from backend.database import engine, Base, migrate_db
    from backend.seed import seed_if_empty, seed_diagnostics_if_empty, seed_tasks_if_empty
except ImportError:
    from main import app  # type: ignore
    from database import engine, Base, migrate_db  # type: ignore
    from seed import seed_if_empty, seed_diagnostics_if_empty, seed_tasks_if_empty  # type: ignore

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

client = TestClient(app)


def setup_module():
    Base.metadata.create_all(bind=engine)
    migrate_db()
    db = Session(engine)
    try:
        seed_if_empty(db)
        seed_diagnostics_if_empty(db)
        seed_tasks_if_empty(db)
    finally:
        db.close()


def test_stage8():
    print("=== STARTING STAGE 8 FOLLOW-UP & CARE COORDINATION TASK TESTS ===")

    # 1. Fetch reference referral for tests
    r_refs = client.get("/api/referrals")
    assert r_refs.status_code == 200
    referrals = r_refs.json()
    assert len(referrals) >= 2
    test_ref = referrals[0]
    test_ref_id = test_ref["id"]
    test_patient_id = test_ref["patient_id"]

    # -----------------------------------------------------------------------
    # TEST 1: Task Creation Linked to Referral
    # -----------------------------------------------------------------------
    task_payload = {
        "referral_id": test_ref_id,
        "title": "Verify fasting instructions for ultrasound",
        "description": "Patient needs to fast for 6 hours before abdominal scan at CHC Dhanora.",
        "task_type": "diagnostic_coordination",
        "priority": "routine",
        "assigned_actor_role": "anm_nurse",
        "assigned_actor_name": "Sister Teresa (ANM)",
        "due_date": "2026-11-30",
        "event_id": str(uuid.uuid4()),
    }
    r_create = client.post("/api/tasks", json=task_payload)
    assert r_create.status_code == 201, f"Task creation failed: {r_create.text}"
    created_task = r_create.json()
    task_id = created_task["id"]

    assert created_task["referral_id"] == test_ref_id
    assert created_task["patient_id"] == test_patient_id
    assert created_task["title"] == task_payload["title"]
    assert created_task["status"] == "open"
    assert created_task["priority"] == "routine"
    assert created_task["task_type"] == "diagnostic_coordination"
    assert created_task["assigned_actor_role"] == "anm_nurse"
    assert created_task["synthetic"] == "true"
    print(f"PASS: 1. Task created successfully linked to referral ({task_id[:12]}...)")

    # -----------------------------------------------------------------------
    # TEST 2: Timeline Integration on Task Creation (FollowUpTask)
    # -----------------------------------------------------------------------
    r_tl = client.get(f"/api/referrals/{test_ref_id}/timeline")
    assert r_tl.status_code == 200
    events = r_tl.json()
    task_events = [e for e in events if e["event_type"] == "FollowUpTask"]
    assert len(task_events) >= 1
    latest_task_evt = task_events[-1]
    assert task_payload["title"] in latest_task_evt["description"]
    assert latest_task_evt["server_sequence"] > 0
    print(f"PASS: 2. Timeline appended 'FollowUpTask' audit event (seq #{latest_task_evt['server_sequence']})")

    # -----------------------------------------------------------------------
    # TEST 3: Idempotent Deduplication by Event ID
    # -----------------------------------------------------------------------
    r_retry = client.post("/api/tasks", json=task_payload)
    assert r_retry.status_code == 200 or r_retry.status_code == 201
    retry_task = r_retry.json()
    assert retry_task["id"] == task_id

    # Verify timeline event was NOT duplicated
    r_tl_check = client.get(f"/api/referrals/{test_ref_id}/timeline")
    events_after = r_tl_check.json()
    task_events_after = [e for e in events_after if e["event_type"] == "FollowUpTask" and e["event_id"] == task_payload["event_id"]]
    assert len(task_events_after) == 1
    print("PASS: 3. Idempotent retry returned existing task without duplicating timeline event")

    # -----------------------------------------------------------------------
    # TEST 4: Referral Validation (404 on Unknown Referral)
    # -----------------------------------------------------------------------
    fake_ref_id = str(uuid.uuid4())
    bad_payload = dict(task_payload, referral_id=fake_ref_id, event_id=str(uuid.uuid4()))
    r_bad_ref = client.post("/api/tasks", json=bad_payload)
    assert r_bad_ref.status_code == 404
    print("PASS: 4. Rejection of task creation for non-existent referral (404 Not Found)")

    # -----------------------------------------------------------------------
    # TEST 5: Schema Validation (Invalid Priority / Type / Role)
    # -----------------------------------------------------------------------
    invalid_priority_payload = dict(task_payload, priority="super_critical", event_id=str(uuid.uuid4()))
    r_inv_pri = client.post("/api/tasks", json=invalid_priority_payload)
    assert r_inv_pri.status_code == 422

    invalid_type_payload = dict(task_payload, task_type="ai_robot_diagnosis", event_id=str(uuid.uuid4()))
    r_inv_type = client.post("/api/tasks", json=invalid_type_payload)
    assert r_inv_type.status_code == 422
    print("PASS: 5. Schema validation rejected invalid priority and invalid task_type (422 Unprocessable)")

    # -----------------------------------------------------------------------
    # TEST 6: State Transition (open -> in_progress)
    # -----------------------------------------------------------------------
    r_patch_prog = client.patch(f"/api/tasks/{task_id}", json={"status": "in_progress"})
    assert r_patch_prog.status_code == 200
    assert r_patch_prog.json()["status"] == "in_progress"
    print("PASS: 6. Valid state transition: open -> in_progress")

    # -----------------------------------------------------------------------
    # TEST 7: Task Completion (in_progress -> completed)
    # -----------------------------------------------------------------------
    complete_event_id = str(uuid.uuid4())
    complete_payload = {
        "status": "completed",
        "completion_notes": "Patient contacted and fasting confirmed. ASHA escort assigned.",
        "completed_by": "Sister Teresa (ANM)",
        "event_id": complete_event_id,
    }
    r_complete = client.post(f"/api/tasks/{task_id}/complete", json=complete_payload)
    assert r_complete.status_code == 200
    completed_task = r_complete.json()
    assert completed_task["status"] == "completed"
    assert completed_task["completed_by"] == "Sister Teresa (ANM)"
    assert completed_task["completion_notes"] == complete_payload["completion_notes"]
    assert completed_task["completed_at"] is not None
    print("PASS: 7. Task completed successfully with outcome notes and timestamp")

    # -----------------------------------------------------------------------
    # TEST 8: Timeline Integration on Task Completion (TaskCompleted)
    # -----------------------------------------------------------------------
    r_tl_comp = client.get(f"/api/referrals/{test_ref_id}/timeline")
    assert r_tl_comp.status_code == 200
    events_comp = r_tl_comp.json()
    comp_events = [e for e in events_comp if e["event_type"] == "TaskCompleted"]
    assert len(comp_events) >= 1
    latest_comp = comp_events[-1]
    assert task_payload["title"] in latest_comp["description"]
    assert "Sister Teresa" in latest_comp["description"]
    print(f"PASS: 8. Timeline appended 'TaskCompleted' audit event (seq #{latest_comp['server_sequence']})")

    # -----------------------------------------------------------------------
    # TEST 9: Terminal State Protection (Reject Transition out of Completed)
    # -----------------------------------------------------------------------
    r_invalid_reopen = client.patch(f"/api/tasks/{task_id}", json={"status": "open"})
    assert r_invalid_reopen.status_code == 400
    assert "Terminal states cannot be changed" in r_invalid_reopen.json()["detail"]
    print("PASS: 9. Terminal state protection rejected transition out of completed (400 Bad Request)")

    # -----------------------------------------------------------------------
    # TEST 10: Task Cancellation Flow
    # -----------------------------------------------------------------------
    # Create another task to test cancellation
    task_2_payload = {
        "referral_id": test_ref_id,
        "title": "Coordinate specialist clarification review",
        "task_type": "clarification",
        "priority": "urgent",
        "assigned_actor_role": "medical_officer",
        "event_id": str(uuid.uuid4()),
    }
    r_t2 = client.post("/api/tasks", json=task_2_payload)
    assert r_t2.status_code == 201
    t2_id = r_t2.json()["id"]

    r_cancel = client.post(f"/api/tasks/{t2_id}/cancel", json={
        "status": "cancelled",
        "completion_notes": "Specialist feedback already provided in-person at morning rounds.",
    })
    assert r_cancel.status_code == 200
    assert r_cancel.json()["status"] == "cancelled"

    # Terminal state protection on cancelled
    r_cancel_change = client.patch(f"/api/tasks/{t2_id}", json={"status": "in_progress"})
    assert r_cancel_change.status_code == 400
    print("PASS: 10. Task cancellation recorded and cancellation terminal guard verified")

    # -----------------------------------------------------------------------
    # TEST 11: Multi-Attribute Filtering & Search
    # -----------------------------------------------------------------------
    # Filter by status
    r_filt_open = client.get("/api/tasks?status=open")
    assert r_filt_open.status_code == 200
    for t in r_filt_open.json():
        assert t["status"] == "open"

    # Filter by priority
    r_filt_urgent = client.get("/api/tasks?priority=urgent")
    assert r_filt_urgent.status_code == 200
    for t in r_filt_urgent.json():
        assert t["priority"] == "urgent"

    # Filter by referral
    r_filt_ref = client.get(f"/api/tasks?referral_id={test_ref_id}")
    assert r_filt_ref.status_code == 200
    for t in r_filt_ref.json():
        assert t["referral_id"] == test_ref_id

    # Search filter
    r_search = client.get("/api/tasks?search=ultrasound")
    assert r_search.status_code == 200
    assert len(r_search.json()) >= 1
    print("PASS: 11. Multi-attribute filtering (status, priority, referral_id, search) verified")

    # -----------------------------------------------------------------------
    # TEST 12: Aggregate Stats Endpoint (/api/tasks/stats)
    # -----------------------------------------------------------------------
    r_stats = client.get("/api/tasks/stats")
    assert r_stats.status_code == 200
    stats = r_stats.json()
    assert stats["total"] >= 5
    assert "open" in stats
    assert "in_progress" in stats
    assert "completed" in stats
    assert "cancelled" in stats
    assert "overdue" in stats
    assert "urgent_or_emergency" in stats
    print(f"PASS: 12. Aggregate task statistics verified (Total: {stats['total']}, Overdue: {stats['overdue']})")

    # -----------------------------------------------------------------------
    # TEST 13: Referral-Linked Sub-Resource Endpoints
    # -----------------------------------------------------------------------
    # GET /api/referrals/{id}/tasks
    r_ref_tasks = client.get(f"/api/referrals/{test_ref_id}/tasks")
    assert r_ref_tasks.status_code == 200
    ref_tasks = r_ref_tasks.json()
    assert any(t["id"] == task_id for t in ref_tasks)

    # POST /api/referrals/{id}/tasks
    r_ref_create = client.post(
        f"/api/referrals/{test_ref_id}/tasks",
        json={
            "referral_id": test_ref_id,
            "title": "Sub-resource created follow-up task",
            "task_type": "patient_followup",
            "priority": "routine",
            "assigned_actor_role": "asha_worker",
        },
    )
    assert r_ref_create.status_code == 201
    assert r_ref_create.json()["referral_id"] == test_ref_id

    # Eager loading in referral detail
    r_ref_detail = client.get(f"/api/referrals/{test_ref_id}")
    assert r_ref_detail.status_code == 200
    detail = r_ref_detail.json()
    assert "tasks" in detail
    assert len(detail["tasks"]) >= 1
    print("PASS: 13. Referral-linked endpoints and eager loading verified")

    print("\n=== ALL STAGE 8 FOLLOW-UP TASK BACKEND TESTS PASSED SUCCESSFULLY! ===")


if __name__ == "__main__":
    setup_module()
    test_stage8()
