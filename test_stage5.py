"""CareBridge Stage 5 Specialist Feedback Workflow Test Suite."""

import sys
import uuid
from pathlib import Path

backend_dir = Path(__file__).resolve().parent / "backend"
sys.path.insert(0, str(backend_dir))

from fastapi.testclient import TestClient
# pyrefly: ignore[missing-import]
from main import app

def run_tests():
    print("=== STARTING STAGE 5 SPECIALIST WORKFLOW TESTS ===")
    run_id = uuid.uuid4().hex[:6]

    with TestClient(app) as client:
        # Step 0: Fetch patients & facilities
        pts = client.get("/api/patients").json()
        facs = client.get("/api/facilities").json()
        p_id = pts[0]["id"]
        src_id = facs[0]["id"]
        dst_id = facs[2]["id"]

        # Helper to create and advance referral to 'awaiting_feedback' via Stage 4 workflow
        def create_awaiting_feedback_ref(priority="routine", reason="Specialist test ref"):
            uid = uuid.uuid4().hex[:8]
            # 1. Create
            r = client.post("/api/referrals", json={
                "patient_id": p_id,
                "source_facility_id": src_id,
                "destination_facility_id": dst_id,
                "reason": f"{reason} ({uid})",
                "priority": priority,
                "event_id": f"ref-{run_id}-{uid}"
            })
            assert r.status_code == 201
            ref_id = r.json()["id"]

            # 2. Acknowledge
            r = client.post(f"/api/referrals/{ref_id}/acknowledge", json={
                "actor_name": "Test Receiving Desk",
                "event_id": f"ack-{run_id}-{uid}"
            })
            assert r.status_code == 200

            # 3. Attend
            r = client.post(f"/api/referrals/{ref_id}/attendance", json={
                "attended": True,
                "actor_name": "Test Triage",
                "event_id": f"att-{run_id}-{uid}"
            })
            assert r.status_code == 200

            # 4. Assess -> awaiting_feedback
            r = client.post(f"/api/referrals/{ref_id}/disposition", json={
                "disposition_type": "assessed",
                "notes": "Patient assessed at receiving facility; awaiting specialist review",
                "actor_name": "Test MO",
                "event_id": f"disp-{run_id}-{uid}"
            })
            assert r.status_code == 200
            assert r.json()["status"] == "awaiting_feedback"
            return ref_id

        # -------------------------------------------------------------------
        # Test 1: Specialist Queue & Review Context
        # -------------------------------------------------------------------
        ref_emerg = create_awaiting_feedback_ref(priority="emergency", reason="Chest pain emergency")
        ref_rout = create_awaiting_feedback_ref(priority="routine", reason="Routine joint consult")

        # Fetch queue
        r_q = client.get("/api/specialist/queue")
        assert r_q.status_code == 200
        queue = r_q.json()
        assert len(queue) >= 2
        # Check priority sorting (emergency before routine)
        emerg_idx = next(i for i, r in enumerate(queue) if r["id"] == ref_emerg)
        rout_idx = next(i for i, r in enumerate(queue) if r["id"] == ref_rout)
        assert emerg_idx < rout_idx, "Emergency referrals should appear before routine in specialist queue!"
        print(f"PASS: 1. Specialist queue retrieved ({len(queue)} referrals) with priority sorting")

        # Fetch review context for single referral
        r_ctx = client.get(f"/api/specialist/referrals/{ref_emerg}")
        assert r_ctx.status_code == 200
        ctx = r_ctx.json()
        assert ctx["patient"]["id"] == p_id
        assert ctx["source_facility"]["id"] == src_id
        assert ctx["destination_facility"]["id"] == dst_id
        assert ctx["attendance_status"] == "attended"
        print("PASS: 2. Review context retrieved with patient, facility, and attendance details")

        # -------------------------------------------------------------------
        # Test 2: Submit Specialist Response — Guidance
        # -------------------------------------------------------------------
        resp_event_1 = f"spec-evt-{run_id}-001"
        r_resp1 = client.post(f"/api/specialist/referrals/{ref_emerg}/responses", json={
            "response_type": "guidance",
            "content": "Perform bedside 12-lead ECG and initiate continuous cardiac telemetry; stat troponin I.",
            "recommendations": "If troponin is elevated > 0.04 ng/mL, notify cardiology on-call immediately.",
            "specialist_name": "Dr. V. Rao (Cardiologist)",
            "specialty": "Cardiology",
            "event_id": resp_event_1
        })
        assert r_resp1.status_code == 201, f"Response failed: {r_resp1.status_code} {r_resp1.text}"
        data1 = r_resp1.json()
        assert data1["response_type"] == "guidance"
        assert data1["specialist_name"] == "Dr. V. Rao (Cardiologist)"
        assert data1["synthetic"] == "true"
        print("PASS: 3. Specialist guidance recorded successfully")

        # Verify referral transitioned to 'feedback_received'
        r_after1 = client.get(f"/api/referrals/{ref_emerg}").json()
        assert r_after1["status"] == "feedback_received", f"Expected feedback_received, got {r_after1['status']}"
        print("PASS: Referral lifecycle transitioned to 'feedback_received'")

        # Verify timeline has SpecialistFeedback event
        t1 = client.get(f"/api/referrals/{ref_emerg}/timeline").json()
        last_evt = t1[-1]
        assert last_evt["event_type"] == "SpecialistFeedback"
        assert "troponin" in last_evt["description"].lower()
        print(f"PASS: Timeline appended 'SpecialistFeedback' event (seq #{last_evt['server_sequence']})")

        # Verify Idempotent submission retry
        r_retry = client.post(f"/api/specialist/referrals/{ref_emerg}/responses", json={
            "response_type": "guidance",
            "content": "Duplicate guidance retry",
            "event_id": resp_event_1
        })
        assert r_retry.status_code == 201 or r_retry.status_code == 200
        t1_after_retry = client.get(f"/api/referrals/{ref_emerg}/timeline").json()
        assert len(t1_after_retry) == len(t1), "Duplicate event created on idempotent retry!"
        print("PASS: Idempotent retry safely returned without duplicating timeline event")

        # -------------------------------------------------------------------
        # Test 3: Clarification Request Workflow
        # -------------------------------------------------------------------
        ref_clar = create_awaiting_feedback_ref(priority="urgent", reason="Abdominal mass clarification test")
        r_clar = client.post(f"/api/specialist/referrals/{ref_clar}/responses", json={
            "response_type": "clarification_needed",
            "content": "Primary ultrasound report mentions cystic lesion but lacks Doppler vascular flow description.",
            "clarification_questions": "1. Is there internal vascularity? 2. Is there ascites present?",
            "recommendations": "Repeat targeted pelvic ultrasound with color Doppler and upload report.",
            "specialist_name": "Dr. K. Patel (Radiologist)",
            "event_id": f"clar-evt-{run_id}-001"
        })
        assert r_clar.status_code == 201
        clar_data = r_clar.json()
        assert clar_data["response_type"] == "clarification_needed"
        assert clar_data["clarification_questions"] is not None

        # Verify referral transitioned to 'clarification_needed'
        r_after_clar = client.get(f"/api/referrals/{ref_clar}").json()
        assert r_after_clar["status"] == "clarification_needed"
        print("PASS: 4. Clarification request recorded (status -> 'clarification_needed')")

        # Timeline has ClarificationRequest event
        t_clar = client.get(f"/api/referrals/{ref_clar}/timeline").json()
        assert t_clar[-1]["event_type"] == "ClarificationRequest"
        print(f"PASS: Timeline appended 'ClarificationRequest' event (seq #{t_clar[-1]['server_sequence']})")

        # -------------------------------------------------------------------
        # Test 4: In-Person Evaluation Recommended Workflow
        # -------------------------------------------------------------------
        ref_inperson = create_awaiting_feedback_ref(reason="Complex wound consult")
        r_inperson = client.post(f"/api/specialist/referrals/{ref_inperson}/responses", json={
            "response_type": "in_person_recommended",
            "content": "Wound appearance suggests deep tissue involvement requiring specialist surgical debridement.",
            "in_person_urgency": "within_48h",
            "recommendations": "Schedule patient for surgical day-care clinic slot on Tuesday morning.",
            "specialist_name": "Dr. S. Nair (General Surgeon)",
            "event_id": f"inp-evt-{run_id}-001"
        })
        assert r_inperson.status_code == 201
        inp_data = r_inperson.json()
        assert inp_data["response_type"] == "in_person_recommended"
        assert inp_data["in_person_urgency"] == "within_48h"
        print("PASS: 5. In-person evaluation recommendation recorded with urgency window")

        # -------------------------------------------------------------------
        # Test 5: Redirection & Unable to Review Workflows
        # -------------------------------------------------------------------
        # Redirection recommendation
        ref_redir = create_awaiting_feedback_ref(reason="Pediatric cardiology consult")
        r_redir = client.post(f"/api/specialist/referrals/{ref_redir}/responses", json={
            "response_type": "redirected",
            "redirect_facility_id": facs[4]["id"],
            "content": "Specialized pediatric cardiology care required; District Hospital does not have pediatric ICU backup.",
            "recommendations": "Transfer referral to Sub-District Hospital Kamalapur.",
            "event_id": f"red-evt-{run_id}-001"
        })
        assert r_redir.status_code == 201
        assert r_redir.json()["response_type"] == "redirected"
        print("PASS: 6. Specialist redirection recommendation recorded")

        # Unable to review
        ref_unable = create_awaiting_feedback_ref(reason="Illegible referral details")
        r_unable = client.post(f"/api/specialist/referrals/{ref_unable}/responses", json={
            "response_type": "unable_to_review",
            "content": "Clinical history provided is completely blank and patient chart could not be retrieved.",
            "recommendations": "Referring clinician must resubmit referral with baseline history.",
            "event_id": f"unb-evt-{run_id}-001"
        })
        assert r_unable.status_code == 201
        assert r_unable.json()["response_type"] == "unable_to_review"
        print("PASS: 7. 'Unable to review' response recorded with reason")

        # -------------------------------------------------------------------
        # Test 6: Response History (Multiple Responses for Same Referral)
        # -------------------------------------------------------------------
        # Add follow-up note to ref_clar (e.g. after lab data was received)
        r_resp2 = client.post(f"/api/specialist/referrals/{ref_clar}/responses", json={
            "response_type": "guidance",
            "content": "Follow-up review: Doppler flow is normal; benign appearance confirmed. Conservative medical management indicated.",
            "recommendations": "Routine 3-month ultrasound follow-up at primary health centre.",
            "specialist_name": "Dr. K. Patel (Radiologist)",
            "event_id": f"followup-evt-{run_id}-002"
        })
        assert r_resp2.status_code == 201

        # Retrieve response history list
        r_hist = client.get(f"/api/specialist/referrals/{ref_clar}/responses")
        assert r_hist.status_code == 200
        history = r_hist.json()
        assert len(history) == 2, f"Expected 2 responses in history, got {len(history)}"
        assert history[0]["response_type"] == "clarification_needed"
        assert history[1]["response_type"] == "guidance"
        print(f"PASS: 8. Response history preserved without overwriting ({len(history)} responses recorded)")

        # -------------------------------------------------------------------
        # Test 7: Error & Edge Case Validations
        # -------------------------------------------------------------------
        # 404 on non-existent referral
        r_err404 = client.post("/api/specialist/referrals/00000000-0000-0000-0000-000000000999/responses", json={
            "response_type": "guidance",
            "content": "Valid content length for test"
        })
        assert r_err404.status_code == 404
        print("PASS: 9. 404 error on non-existent referral ID")

        # 400 on referral in ineligible state (e.g. 'created' - before receiving facility triage)
        r_fresh = client.post("/api/referrals", json={
            "patient_id": p_id,
            "source_facility_id": src_id,
            "destination_facility_id": dst_id,
            "reason": "Fresh referral not yet triaged",
            "priority": "routine",
            "event_id": f"fresh-ref-{run_id}"
        }).json()
        r_ineligible = client.post(f"/api/specialist/referrals/{r_fresh['id']}/responses", json={
            "response_type": "guidance",
            "content": "Attempting specialist review before receiving triage"
        })
        assert r_ineligible.status_code == 400
        assert "Cannot submit specialist feedback" in r_ineligible.json()["detail"]
        print("PASS: 10. Rejection of specialist review on un-triaged referral (400 Bad Request)")

        # 422 on invalid response_type
        r_bad_type = client.post(f"/api/specialist/referrals/{ref_emerg}/responses", json={
            "response_type": "invalid_type",
            "content": "Valid content length for test"
        })
        assert r_bad_type.status_code == 422
        print("PASS: 11. Rejection of invalid response_type (422 Unprocessable Entity)")

        # 404 on invalid redirect_facility_id
        r_bad_redir = client.post(f"/api/specialist/referrals/{ref_emerg}/responses", json={
            "response_type": "redirected",
            "redirect_facility_id": "00000000-0000-0000-0000-000000000999",
            "content": "Redirect to non-existent facility"
        })
        assert r_bad_redir.status_code == 404
        print("PASS: 12. Rejection of non-existent redirect facility (404 Not Found)")

    print("\n=== ALL STAGE 5 BACKEND TESTS PASSED SUCCESSFULLY! ===")

if __name__ == "__main__":
    run_tests()
