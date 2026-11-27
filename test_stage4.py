"""CareBridge Stage 4 Receiving Facility Workflow Test Suite."""

import sys
import uuid
from pathlib import Path

backend_dir = Path(__file__).resolve().parent / "backend"
sys.path.insert(0, str(backend_dir))

from fastapi.testclient import TestClient
from main import app

def run_tests():
    print("=== STARTING STAGE 4 RECEIVING FACILITY TESTS ===")
    run_id = uuid.uuid4().hex[:6]

    with TestClient(app) as client:
        # Step 0: Fetch patients & facilities to create fresh referrals for testing
        pts = client.get("/api/patients").json()
        facs = client.get("/api/facilities").json()
        p_id = pts[0]["id"]
        src_id = facs[0]["id"]
        dst_id = facs[2]["id"]

        # Helper to create fresh referral with unique event_id
        def create_test_ref(label="test-ref"):
            uid = uuid.uuid4().hex[:8]
            r = client.post("/api/referrals", json={
                "patient_id": p_id,
                "source_facility_id": src_id,
                "destination_facility_id": dst_id,
                "reason": f"{label} ({uid})",
                "priority": "routine",
                "event_id": f"ref-evt-{run_id}-{uid}"
            })
            assert r.status_code == 201, f"Failed create test ref: {r.status_code} {r.text}"
            return r.json()["id"]

        # -------------------------------------------------------------------
        # Test 1: Acknowledge Referral (Happy Path)
        # -------------------------------------------------------------------
        ref1 = create_test_ref("Lifecycle happy path")
        ack_event_id = f"ack-{run_id}-001"

        r_ack = client.post(f"/api/referrals/{ref1}/acknowledge", json={
            "notes": "District Hospital front desk verified bed and clinical slot availability",
            "actor_name": "Nurse Coordinator Priya",
            "event_id": ack_event_id
        })
        assert r_ack.status_code == 200, f"Ack failed: {r_ack.status_code} {r_ack.text}"
        ack_data = r_ack.json()
        assert ack_data["status"] == "acknowledged", f"Expected 'acknowledged', got {ack_data['status']}"
        print("PASS: 1. Valid referral acknowledged (status -> 'acknowledged')")

        # Verify timeline
        t1 = client.get(f"/api/referrals/{ref1}/timeline").json()
        assert len(t1) == 2
        assert t1[1]["event_type"] == "FacilityAcked"
        assert t1[1]["server_sequence"] > t1[0]["server_sequence"]
        print(f"PASS: Timeline appended 'FacilityAcked' with sequence #{t1[1]['server_sequence']}")

        # Test Idempotent Retry on Acknowledge
        r_ack_retry = client.post(f"/api/referrals/{ref1}/acknowledge", json={
            "notes": "Duplicate retry attempt",
            "event_id": ack_event_id
        })
        assert r_ack_retry.status_code == 200
        t1_retry = client.get(f"/api/referrals/{ref1}/timeline").json()
        assert len(t1_retry) == 2, "Duplicate event created on retry!"
        print("PASS: Idempotent acknowledge retry did not duplicate event")

        # -------------------------------------------------------------------
        # Test 2: Invalid State Transitions for Acknowledge
        # -------------------------------------------------------------------
        # Trying to re-acknowledge with a different event_id
        r_reack = client.post(f"/api/referrals/{ref1}/acknowledge", json={
            "notes": "Different event id re-ack",
            "event_id": f"ack-{run_id}-diff"
        })
        assert r_reack.status_code == 400
        assert "Cannot acknowledge" in r_reack.json()["detail"]
        print("PASS: Rejection of re-acknowledging an already acknowledged referral (400 Bad Request)")

        # 404 for non-existent referral ID
        r_404 = client.post("/api/referrals/00000000-0000-0000-0000-000000000999/acknowledge", json={})
        assert r_404.status_code == 404
        print("PASS: 404 on non-existent referral acknowledge")

        # -------------------------------------------------------------------
        # Test 3: Record Patient Attendance
        # -------------------------------------------------------------------
        # Try recording attendance on unacknowledged referral -> must fail (400)
        unacked_ref = create_test_ref("Unacknowledged ref for attendance test")
        r_bad_att = client.post(f"/api/referrals/{unacked_ref}/attendance", json={
            "attended": True,
            "notes": "Patient arrived before ack"
        })
        assert r_bad_att.status_code == 400
        assert "must be acknowledged" in r_bad_att.json()["detail"]
        print("PASS: Rejection of recording attendance on unacknowledged referral (400 Bad Request)")

        # Happy path attendance on ref1 (which is acknowledged)
        att_event_id = f"att-{run_id}-001"
        r_att = client.post(f"/api/referrals/{ref1}/attendance", json={
            "attended": True,
            "notes": "Patient presented at OPD desk with paper slip",
            "actor_name": "Triage Officer Manoj",
            "event_id": att_event_id
        })
        assert r_att.status_code == 200, f"Attendance failed: {r_att.status_code} {r_att.text}"
        att_data = r_att.json()
        assert att_data["status"] == "attended"
        assert att_data["attendance_status"] == "attended"
        assert att_data["attended_at"] is not None
        print("PASS: Patient attendance recorded successfully (status -> 'attended')")

        # Verify timeline
        t2 = client.get(f"/api/referrals/{ref1}/timeline").json()
        assert len(t2) == 3
        assert t2[2]["event_type"] == "PatientAttended"
        assert t2[2]["server_sequence"] > t2[1]["server_sequence"]
        print(f"PASS: Timeline appended 'PatientAttended' with sequence #{t2[2]['server_sequence']}")

        # Duplicate attendance attempt -> 400
        r_dup_att = client.post(f"/api/referrals/{ref1}/attendance", json={
            "attended": True,
            "event_id": f"att-{run_id}-dup"
        })
        assert r_dup_att.status_code == 400
        assert "already been recorded" in r_dup_att.json()["detail"]
        print("PASS: Rejection of duplicate attendance recording (400 Bad Request)")

        # -------------------------------------------------------------------
        # Test 4: Record Operational Disposition
        # -------------------------------------------------------------------
        # Precondition check: cannot record 'assessed' if patient has not attended
        ref_no_att = create_test_ref("Ref acked but no attendance")
        client.post(f"/api/referrals/{ref_no_att}/acknowledge", json={})
        r_bad_disp = client.post(f"/api/referrals/{ref_no_att}/disposition", json={
            "disposition_type": "assessed",
            "notes": "Clinician tried to assess patient without arrival",
            "event_id": f"disp-{run_id}-bad"
        })
        assert r_bad_disp.status_code == 400
        assert "must be recorded as 'attended'" in r_bad_disp.json()["detail"]
        print("PASS: Rejection of 'assessed' disposition without attendance (400 Bad Request)")

        # Happy path 1: 'assessed' on ref1 (which attended) -> status becomes 'awaiting_feedback'
        disp_event_id = f"disp-{run_id}-001"
        r_disp_assessed = client.post(f"/api/referrals/{ref1}/disposition", json={
            "disposition_type": "assessed",
            "notes": "Patient evaluated in surgical OPD; ultrasound advised and specialist feedback pending",
            "actor_name": "Dr. Sharma",
            "event_id": disp_event_id
        })
        assert r_disp_assessed.status_code == 200
        disp1 = r_disp_assessed.json()
        assert disp1["status"] == "awaiting_feedback"
        assert disp1["disposition"] == "assessed"
        print("PASS: Disposition 'assessed' recorded (status -> 'awaiting_feedback')")

        # Timeline has OperationalDisposition
        t3 = client.get(f"/api/referrals/{ref1}/timeline").json()
        assert len(t3) == 4
        assert t3[3]["event_type"] == "OperationalDisposition"
        assert t3[3]["server_sequence"] > t3[2]["server_sequence"]
        print(f"PASS: Timeline appended 'OperationalDisposition' with sequence #{t3[3]['server_sequence']}")

        # Happy path 2: 'redirected'
        ref_redir = create_test_ref("Ref for redirect test")
        client.post(f"/api/referrals/{ref_redir}/acknowledge", json={})
        r_disp_redir = client.post(f"/api/referrals/{ref_redir}/disposition", json={
            "disposition_type": "redirected",
            "redirect_facility_id": facs[4]["id"],
            "notes": "Requires tertiary cardiology unit not available here",
            "actor_name": "Desk Officer",
            "event_id": f"disp-{run_id}-redir"
        })
        assert r_disp_redir.status_code == 200
        assert r_disp_redir.json()["status"] == "completed"
        assert r_disp_redir.json()["disposition"] == "redirected"
        print("PASS: Disposition 'redirected' recorded (status -> 'completed')")

        # Happy path 3: 'did_not_attend' (No-show)
        ref_noshow = create_test_ref("Ref for no-show test")
        client.post(f"/api/referrals/{ref_noshow}/acknowledge", json={})
        r_disp_noshow = client.post(f"/api/referrals/{ref_noshow}/disposition", json={
            "disposition_type": "did_not_attend",
            "notes": "Patient did not report within 7 days window; closed after ASHA phone follow-up",
            "event_id": f"disp-{run_id}-noshow"
        })
        assert r_disp_noshow.status_code == 200
        assert r_disp_noshow.json()["status"] == "cancelled"
        assert r_disp_noshow.json()["disposition"] == "did_not_attend"
        print("PASS: Disposition 'did_not_attend' recorded (status -> 'cancelled')")

        # Happy path 4: 'unable_to_process'
        ref_unable = create_test_ref("Ref unable to process")
        client.post(f"/api/referrals/{ref_unable}/acknowledge", json={})
        r_disp_unable = client.post(f"/api/referrals/{ref_unable}/disposition", json={
            "disposition_type": "unable_to_process",
            "notes": "Radiology ultrasound machine undergoing scheduled 14-day calibration overhaul",
            "event_id": f"disp-{run_id}-unable"
        })
        assert r_disp_unable.status_code == 200
        assert r_disp_unable.json()["status"] == "cancelled"
        assert r_disp_unable.json()["disposition"] == "unable_to_process"
        print("PASS: Disposition 'unable_to_process' recorded with reason (status -> 'cancelled')")

        # Cannot record disposition on completed/cancelled referral
        r_bad_final = client.post(f"/api/referrals/{ref_unable}/disposition", json={
            "disposition_type": "assessed",
            "notes": "Should fail because already cancelled",
            "event_id": f"disp-{run_id}-finalbad"
        })
        assert r_bad_final.status_code == 400
        assert "already finalized" in r_bad_final.json()["detail"]
        print("PASS: Rejection of disposition change on finalized referral (400 Bad Request)")

    print("\n=== ALL STAGE 4 BACKEND TESTS PASSED SUCCESSFULLY! ===")

if __name__ == "__main__":
    run_tests()
