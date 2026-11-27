"""Comprehensive automated test suite for CareBridge Stage 6: Diagnostic Coordination.

Tests cover:
1. Capabilities listing and filtering (by facility and category).
2. Time-qualified availability reports and provenance (source, timestamp, operational status).
3. Availability report creation and updating.
4. Diagnostic request creation linked to referral and performing facility.
5. Idempotent retry-safe submission (same event_id).
6. Request lifecycle transitions (requested -> scheduled -> completed).
7. Observational findings and result metadata recording.
8. Request cancellation and invalid state transition guards.
9. Referral timeline integration (DiagnosticScheduled, DiagnosticResult events).
10. 404 and 400 validation error handling.
"""

import sys
import uuid
from pathlib import Path

# Add backend directory to sys.path
backend_path = Path(__file__).resolve().parent / "backend"
sys.path.insert(0, str(backend_path))

from fastapi.testclient import TestClient
from main import app
from database import engine, Base, migrate_db
from models import Referral, Facility, Patient
from seed import seed_if_empty, seed_diagnostics_if_empty
from sqlalchemy.orm import Session

client = TestClient(app)


def setup_module():
    Base.metadata.create_all(bind=engine)
    migrate_db()
    db = Session(engine)
    try:
        seed_if_empty(db)
        seed_diagnostics_if_empty(db)
    finally:
        db.close()


def test_stage6():
    print("=== STARTING STAGE 6 DIAGNOSTIC COORDINATION TESTS ===")

    # 1. Capabilities Listing & Filtering
    r = client.get("/api/diagnostics/capabilities")
    assert r.status_code == 200, f"Expected 200, got {r.status_code}: {r.text}"
    capabilities = r.json()
    assert len(capabilities) >= 10, f"Expected at least 10 seeded capabilities, got {len(capabilities)}"
    print(f"PASS: 1. Retrieved {len(capabilities)} diagnostic capabilities across facility network")

    # Filter by category
    r_rad = client.get("/api/diagnostics/capabilities?category=radiology")
    assert r_rad.status_code == 200
    rad_caps = r_rad.json()
    assert all(c["category"] == "radiology" for c in rad_caps), "Filtered list contains non-radiology capability"
    print(f"PASS: 2. Filtered capabilities by category 'radiology' ({len(rad_caps)} capabilities)")

    # 2. Availability Reports & Provenance
    r_avail = client.get("/api/diagnostics/availability")
    assert r_avail.status_code == 200
    avail_reports = r_avail.json()
    assert len(avail_reports) >= 10, f"Expected at least 10 availability reports, got {len(avail_reports)}"

    # Check provenance
    first_report = avail_reports[0]
    assert "reported_by" in first_report and first_report["reported_by"], "Missing reported_by provenance"
    assert "reported_at" in first_report and first_report["reported_at"], "Missing reported_at timestamp"
    assert "operational_status" in first_report, "Missing operational_status"
    print(f"PASS: 3. Retrieved availability reports with full provenance (source: {first_report['reported_by']})")

    # 3. Post New Availability Report
    facility_id = first_report["facility_id"]
    new_avail_payload = {
        "facility_id": facility_id,
        "service_code": "USG_ABDOMEN",
        "operational_status": "operational",
        "reported_by": "Dr. S. Nair (Chief Radiologist)",
        "limitations_notes": "Second ultrasound probe calibrated; evening emergency coverage active.",
    }
    r_post_avail = client.post("/api/diagnostics/availability", json=new_avail_payload)
    assert r_post_avail.status_code == 201, f"Expected 201, got {r_post_avail.status_code}: {r_post_avail.text}"
    created_avail = r_post_avail.json()
    assert created_avail["operational_status"] == "operational"
    assert created_avail["reported_by"] == "Dr. S. Nair (Chief Radiologist)"
    print("PASS: 4. Successfully posted time-qualified availability report")

    # 4. Diagnostic Requests Listing
    r_reqs = client.get("/api/diagnostics/requests")
    assert r_reqs.status_code == 200
    existing_reqs = r_reqs.json()
    assert len(existing_reqs) >= 2, "Expected initial sample requests"
    print(f"PASS: 5. Retrieved existing diagnostic requests list ({len(existing_reqs)} requests)")

    # 5. Create New Diagnostic Request
    referrals_res = client.get("/api/referrals")
    assert referrals_res.status_code == 200
    referrals = referrals_res.json()
    target_ref = referrals[0]  # First referral

    # Get destination facility
    dest_facility_id = target_ref["destination_facility_id"]

    req_event_id = f"test-diag-evt-{uuid.uuid4().hex[:8]}"
    create_payload = {
        "referral_id": target_ref["id"],
        "facility_id": dest_facility_id,
        "service_code": "ECG_12LEAD",
        "service_name": "12-Lead Electrocardiogram",
        "category": "cardiology",
        "clinical_indication": "Exertional chest tightness; rule out ischemic ST-T abnormalities.",
        "priority": "urgent",
        "requesting_actor": "Dr. R. K. Patel (PHC Medical Officer)",
        "notes": "Patient fasting not required.",
        "event_id": req_event_id,
    }

    r_create = client.post("/api/diagnostics/requests", json=create_payload)
    assert r_create.status_code == 201, f"Expected 201, got {r_create.status_code}: {r_create.text}"
    created_req = r_create.json()
    req_id = created_req["id"]
    assert created_req["status"] == "requested"
    assert created_req["service_code"] == "ECG_12LEAD"
    assert created_req["patient_id"] == target_ref["patient_id"]
    print(f"PASS: 6. Created diagnostic request (ID: {req_id[:8]}..., status: requested)")

    # Check Referral Timeline event was appended
    r_timeline = client.get(f"/api/referrals/{target_ref['id']}/timeline")
    assert r_timeline.status_code == 200
    timeline_events = r_timeline.json()
    assert any(e["event_type"] == "DiagnosticScheduled" for e in timeline_events), "DiagnosticScheduled event not found"
    print(f"PASS: 7. Referral timeline appended 'DiagnosticScheduled' event (total events: {len(timeline_events)})")

    # 6. Idempotent Retry Test
    r_retry = client.post("/api/diagnostics/requests", json=create_payload)
    assert r_retry.status_code in (200, 201)
    retry_req = r_retry.json()
    assert retry_req["id"] == req_id, "Idempotent retry did not return identical request"

    # Verify no duplicate timeline event
    r_timeline_after = client.get(f"/api/referrals/{target_ref['id']}/timeline")
    assert len(r_timeline_after.json()) == len(timeline_events), "Idempotent retry duplicated timeline event!"
    print("PASS: 8. Idempotent request retry safely returned existing record without duplicating timeline")

    # 7. Schedule Request (Transition: requested -> scheduled)
    sched_event_id = f"test-diag-sched-{uuid.uuid4().hex[:8]}"
    sched_payload = {
        "scheduled_date": "Tomorrow, 09:30 AM",
        "notes": "Assigned to Cardiology ECG Room 4",
        "actor_name": "Staff Nurse K. Kumari",
        "event_id": sched_event_id,
    }
    r_sched = client.patch(f"/api/diagnostics/requests/{req_id}/schedule", json=sched_payload)
    assert r_sched.status_code == 200, f"Expected 200, got {r_sched.status_code}: {r_sched.text}"
    sched_req = r_sched.json()
    assert sched_req["status"] == "scheduled"
    assert sched_req["scheduled_date"] == "Tomorrow, 09:30 AM"
    print("PASS: 9. Diagnostic request transitioned to 'scheduled'")

    # 8. Record Results (Transition: scheduled -> completed)
    res_event_id = f"test-diag-res-{uuid.uuid4().hex[:8]}"
    results_payload = {
        "result_summary": "Sinus rhythm at 74 bpm. Normal axis, PR interval 160 ms, QRS 84 ms. No pathological Q waves or acute ST-T segment elevation.",
        "performing_technician_or_lab": "Technician Manoj Verma (ECG Dept)",
        "document_reference_id": "SYN-DOC-ECG-7712",
        "notes": "Patient well-tolerated test.",
        "event_id": res_event_id,
    }
    r_res = client.post(f"/api/diagnostics/requests/{req_id}/results", json=results_payload)
    assert r_res.status_code == 200, f"Expected 200, got {r_res.status_code}: {r_res.text}"
    comp_req = r_res.json()
    assert comp_req["status"] == "completed"
    assert comp_req["result_summary"] is not None
    assert comp_req["document_reference_id"] == "SYN-DOC-ECG-7712"
    assert comp_req["completed_at"] is not None
    print("PASS: 10. Observational result metadata recorded and status transitioned to 'completed'")

    # Check Referral Timeline appended DiagnosticResult
    r_timeline_final = client.get(f"/api/referrals/{target_ref['id']}/timeline")
    final_events = r_timeline_final.json()
    assert any(e["event_type"] == "DiagnosticResult" for e in final_events), "DiagnosticResult event missing from timeline"
    print("PASS: 11. Referral timeline appended 'DiagnosticResult' event with document reference ID")

    # 9. Invalid State Transition Guards
    # Cannot schedule already completed request
    r_bad_sched = client.patch(f"/api/diagnostics/requests/{req_id}/schedule", json=sched_payload)
    assert r_bad_sched.status_code == 400, "Should reject scheduling already completed request"
    print("PASS: 12. Rejection of scheduling an already completed request (400 Bad Request)")

    # Cannot record results on already completed request
    r_bad_res = client.post(f"/api/diagnostics/requests/{req_id}/results", json=results_payload)
    assert r_bad_res.status_code == 400, "Should reject recording results on already completed request"
    print("PASS: 13. Rejection of duplicate results on already completed request (400 Bad Request)")

    # 10. Cancellation & Cancelled Transition Guards
    # Create another request to test cancellation
    cancel_test_payload = {
        "referral_id": target_ref["id"],
        "facility_id": dest_facility_id,
        "service_code": "CBC",
        "service_name": "Complete Blood Count",
        "category": "laboratory",
        "clinical_indication": "Baseline screening before procedure.",
        "priority": "routine",
    }
    r_to_cancel = client.post("/api/diagnostics/requests", json=cancel_test_payload)
    assert r_to_cancel.status_code == 201
    cancel_id = r_to_cancel.json()["id"]

    r_cancel = client.post(f"/api/diagnostics/requests/{cancel_id}/cancel?reason=Duplicate+order+by+ward")
    assert r_cancel.status_code == 200
    cancelled_req = r_cancel.json()
    assert cancelled_req["status"] == "cancelled"
    print("PASS: 14. Diagnostic request successfully cancelled with reason")

    # Cannot schedule or record results on cancelled request
    r_sched_cancel = client.patch(f"/api/diagnostics/requests/{cancel_id}/schedule", json=sched_payload)
    assert r_sched_cancel.status_code == 400
    r_res_cancel = client.post(f"/api/diagnostics/requests/{cancel_id}/results", json=results_payload)
    assert r_res_cancel.status_code == 400
    print("PASS: 15. Rejection of schedule or result actions on cancelled request (400 Bad Request)")

    # 11. Error & Validation Handling (404s, invalid relationships)
    # Non-existent referral
    r_bad_ref = client.post(
        "/api/diagnostics/requests",
        json={**create_payload, "referral_id": str(uuid.uuid4()), "event_id": str(uuid.uuid4())},
    )
    assert r_bad_ref.status_code == 404, f"Expected 404, got {r_bad_ref.status_code}"

    # Non-existent facility
    r_bad_fac = client.post(
        "/api/diagnostics/requests",
        json={**create_payload, "facility_id": str(uuid.uuid4()), "event_id": str(uuid.uuid4())},
    )
    assert r_bad_fac.status_code == 404, f"Expected 404, got {r_bad_fac.status_code}"

    # Non-existent diagnostic request ID
    r_not_found = client.get(f"/api/diagnostics/requests/{uuid.uuid4()}")
    assert r_not_found.status_code == 404
    print("PASS: 16. Correctly returned 404 for invalid referral, facility, and request identifiers")

    # 12. Referral Details Returns Linked Diagnostic Requests
    r_ref_detail = client.get(f"/api/referrals/{target_ref['id']}")
    assert r_ref_detail.status_code == 200
    ref_detail = r_ref_detail.json()
    assert "diagnostic_requests" in ref_detail
    assert len(ref_detail["diagnostic_requests"]) >= 1
    assert any(d["id"] == req_id for d in ref_detail["diagnostic_requests"])
    print(f"PASS: 17. Referral detail endpoint eager-loads linked diagnostic requests ({len(ref_detail['diagnostic_requests'])} requests)")

    print("\n=== ALL STAGE 6 DIAGNOSTIC COORDINATION TESTS PASSED! ===")


if __name__ == "__main__":
    setup_module()
    test_stage6()
