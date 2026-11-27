"""
CareBridge Stage 10 End-to-End Stabilization & Demo Verification Suite

Simulates the complete patient referral journey across all 9 prior stages:
1. Frontline facility creates referral for rural patient (Stage 3 & 7)
2. Receiving facility acknowledges referral (Stage 4)
3. Patient arrives and attendance is recorded (Stage 4)
4. Operational disposition recorded as 'assessed' -> awaiting_feedback (Stage 4)
5. Specialist physician reviews journey and provides guidance (Stage 5)
6. Diagnostic coordination: request test, schedule, record observational result (Stage 6)
7. Follow-up task created, triaged to ASHA worker, and completed (Stage 8)
8. Monotonic audit event timeline verified end-to-end (Stage 2-8)
9. FHIR R4 interoperability bundle exported and validated (Stage 9)
"""

import sys
import uuid
import requests

BASE_URL = "http://127.0.0.1:8000"

def log_step(msg: str):
    print(f"\n[DEMO JOURNEY] {msg}")

def assert_res(condition: bool, msg: str):
    if not condition:
        print(f"FAILED: {msg}")
        sys.exit(1)
    print(f"PASS: {msg}")

def main():
    print("=" * 70)
    print("CAREBRIDGE STAGE 10: END-TO-END DEMO READINESS SUITE")
    print("=" * 70)

    # 0. Health check
    log_step("Checking System Health & Connectivity...")
    res = requests.get(f"{BASE_URL}/health")
    assert_res(res.status_code == 200 and res.json().get("status") == "healthy", "Backend /health returned healthy status")

    # Fetch patients and facilities
    patients = requests.get(f"{BASE_URL}/api/patients").json()
    facilities = requests.get(f"{BASE_URL}/api/facilities").json()
    assert_res(len(patients) > 0 and len(facilities) >= 2, f"Found {len(patients)} patients and {len(facilities)} facilities")

    patient = patients[0]
    patient_id = patient["id"]
    source_facility = facilities[0]["id"]
    dest_facility = facilities[1]["id"]
    print(f"Selected Patient: {patient['name']} ({patient['synthetic_id']})")
    print(f"Route: {facilities[0]['name']} -> {facilities[1]['name']}")

    # 1. Step 1: Create Referral (Frontline Facility)
    log_step("Step 1: Frontline Healthcare Worker creates Referral...")
    ref_uuid = str(uuid.uuid4())
    create_payload = {
        "id": ref_uuid,
        "patient_id": patient_id,
        "source_facility_id": source_facility,
        "destination_facility_id": dest_facility,
        "reason": "Stage 10 E2E: Severe persistent dyspnea and wheezing requiring secondary evaluation",
        "priority": "urgent",
        "clinical_notes": "Patient reports worsening nighttime cough for 3 weeks. Frontline bronchodilator trial inconclusive.",
        "created_by": "Dr. R. Verma (Medical Officer)",
    }
    res = requests.post(f"{BASE_URL}/api/referrals", json=create_payload)
    assert_res(res.status_code == 201, "Referral created with status 201 Created")
    referral = res.json()
    referral_id = referral["id"]
    assert_res(referral["status"] == "created", f"Initial status is 'created' (ID: {referral_id})")

    # 2. Step 2: Receiving Facility Acknowledges Referral
    log_step("Step 2: Receiving Facility Acknowledges Referral Receipt...")
    ack_res = requests.post(f"{BASE_URL}/api/referrals/{referral_id}/acknowledge", json={
        "acknowledged_by": "Nurse In-Charge Pratima",
        "notes": "Referral acknowledged. Patient file prepared for outpatient triage."
    })
    assert_res(ack_res.status_code == 200, "Referral acknowledged successfully")
    assert_res(ack_res.json()["status"] == "acknowledged", "Referral state transitioned to 'acknowledged'")

    # 3. Step 3: Record Patient Attendance
    log_step("Step 3: Patient Arrives at Receiving Facility — Record Attendance...")
    attend_res = requests.post(f"{BASE_URL}/api/referrals/{referral_id}/attendance", json={
        "attended": True,
        "actor_name": "Reception Triage Officer Amit",
        "notes": "Patient arrived with ASHA escort at OPD desk."
    })
    assert_res(attend_res.status_code == 200, "Patient attendance recorded")
    assert_res(attend_res.json()["status"] == "attended", "Referral state transitioned to 'attended'")

    # 4. Step 4: Record Operational Disposition (Assessed -> Awaiting Feedback)
    log_step("Step 4: Clinical Officer Records Operational Disposition ('assessed')...")
    disp_res = requests.post(f"{BASE_URL}/api/referrals/{referral_id}/disposition", json={
        "disposition_type": "assessed",
        "recorded_by": "Dr. S. Mukherjee (Triage Physician)",
        "notes": "Initial physical exam complete. Suspected atypical respiratory infection. Routed to specialist."
    })
    assert_res(disp_res.status_code == 200, "Operational disposition recorded")
    assert_res(disp_res.json()["status"] == "awaiting_feedback", "Referral state transitioned to 'awaiting_feedback'")

    # 5. Step 5: Specialist Reviews and Responds
    log_step("Step 5: Specialist Reviews Case in Specialist Queue and Submits Guidance...")
    spec_res = requests.post(f"{BASE_URL}/api/specialist/referrals/{referral_id}/responses", json={
        "response_type": "in_person_recommended",
        "content": "Perform high-resolution digital chest radiograph and CBC. Schedule specialist consultation within 48 hours.",
        "recommendations": "Recommend in-person consultation at District Hospital Pulmonology OPD.",
        "in_person_urgency": "within_48h",
        "specialist_name": "Dr. V. Menon (Senior Pulmonologist)"
    })
    assert_res(spec_res.status_code == 201, "Specialist evaluation recorded successfully")
    assert_res(spec_res.json()["response_type"] == "in_person_recommended", "Response type recorded")
    ref_after_spec = requests.get(f"{BASE_URL}/api/referrals/{referral_id}").json()
    assert_res(ref_after_spec["status"] == "feedback_received", "Referral state transitioned to 'feedback_received'")

    # 6. Step 6: Diagnostic Coordination (Requisition, Schedule, Result)
    log_step("Step 6: Diagnostic Coordination — Request, Schedule, and Record Result...")
    diag_req_res = requests.post(f"{BASE_URL}/api/diagnostics/requests", json={
        "referral_id": referral_id,
        "facility_id": dest_facility,
        "service_code": "RAD-XRAY-CHEST",
        "service_name": "Digital Chest X-Ray PA View",
        "category": "radiology",
        "clinical_indication": "Rule out apical consolidation and pleural effusion",
        "priority": "urgent",
        "requesting_actor": "Dr. V. Menon"
    })
    assert_res(diag_req_res.status_code == 201, "Diagnostic requisition created")
    diag_req = diag_req_res.json()
    diag_id = diag_req["id"]
    assert_res(diag_req["status"] == "requested", "Diagnostic status is 'requested'")

    sched_res = requests.patch(f"{BASE_URL}/api/diagnostics/requests/{diag_id}/schedule", json={
        "scheduled_date": "2026-11-28",
        "notes": "Appointment scheduled for morning slot at X-Ray Suite 2.",
        "actor_name": "Radiology Tech K. Lal"
    })
    assert_res(sched_res.status_code == 200, "Diagnostic test scheduled")
    assert_res(sched_res.json()["status"] == "scheduled", "Diagnostic status transitioned to 'scheduled'")

    result_res = requests.post(f"{BASE_URL}/api/diagnostics/requests/{diag_id}/results", json={
        "result_summary": "Mild bilateral peribronchial thickening. No focal lobar consolidation or acute pleural effusion.",
        "performing_technician_or_lab": "Radiology Department DH",
        "document_reference_id": f"DOC-XRAY-{uuid.uuid4().hex[:8].upper()}",
        "notes": "Verified by Chief Radiologist."
    })
    assert_res(result_res.status_code == 200, "Diagnostic results recorded")
    assert_res(result_res.json()["status"] == "completed", "Diagnostic status transitioned to 'completed'")

    # 7. Step 7: Follow-up & Care Coordination Task
    log_step("Step 7: Care Coordination — Assign Follow-up Task to ASHA Worker...")
    task_res = requests.post(f"{BASE_URL}/api/tasks", json={
        "referral_id": referral_id,
        "title": "Home visit for post-evaluation inhaler compliance check",
        "description": "Verify patient understood meter-dose inhaler technique and attends scheduled follow-up appointment.",
        "task_type": "patient_followup",
        "priority": "routine",
        "assigned_actor_role": "asha_worker",
        "assigned_actor_name": "ASHA Sunita Devi",
        "due_date": "2026-12-02"
    })
    assert_res(task_res.status_code == 201, "Follow-up task created")
    task = task_res.json()
    task_id = task["id"]
    assert_res(task["status"] == "open", "Task status is 'open'")

    # Complete the task
    complete_res = requests.post(f"{BASE_URL}/api/tasks/{task_id}/complete", json={
        "status": "completed",
        "completion_notes": "Home visit conducted. Inhaler demonstration observed with good technique. Patient comfortable.",
        "completed_by": "ASHA Sunita Devi"
    })
    assert_res(complete_res.status_code == 200, "Task completed successfully")
    assert_res(complete_res.json()["status"] == "completed", "Task status transitioned to 'completed'")

    # 8. Step 8: Verify Complete Timeline Sequence
    log_step("Step 8: Verifying Referral Event Timeline & Monotonic Sequence...")
    timeline_res = requests.get(f"{BASE_URL}/api/referrals/{referral_id}/timeline")
    assert_res(timeline_res.status_code == 200, "Retrieved referral event timeline")
    timeline = timeline_res.json()
    event_types = [e["event_type"] for e in timeline]
    print(f"Recorded Event Types ({len(timeline)} events): {' -> '.join(event_types)}")

    expected_events = [
        "ReferralCreated",
        "FacilityAcked",
        "PatientAttended",
        "OperationalDisposition",
        "SpecialistFeedback",
        "DiagnosticScheduled",
        "DiagnosticResult",
        "FollowUpTask",
        "TaskCompleted"
    ]
    for ev in expected_events:
        assert_res(ev in event_types, f"Timeline contains '{ev}'")

    # Verify monotonic sequence numbers
    seqs = [e["server_sequence"] for e in timeline if e.get("server_sequence") is not None]
    assert_res(seqs == sorted(seqs), "Audit timeline events are monotonically ordered")

    # 9. Step 9: FHIR R4 Interoperability Bundle Export
    log_step("Step 9: Exporting and Validating Synthetic FHIR R4 Bundle...")
    fhir_res = requests.get(f"{BASE_URL}/api/referrals/{referral_id}/fhir")
    assert_res(fhir_res.status_code == 200, "FHIR export endpoint returned 200 OK")
    bundle = fhir_res.json()

    assert_res(bundle.get("resourceType") == "Bundle", "Export is a FHIR Bundle")
    assert_res(bundle.get("type") == "collection", "Bundle type is 'collection'")

    entries = bundle.get("entry", [])
    entry_types = [entry["resource"]["resourceType"] for entry in entries]
    print(f"Exported FHIR Resources ({len(entries)}): {', '.join(entry_types)}")

    # Check required resources
    assert_res("Patient" in entry_types, "Bundle contains FHIR Patient")
    assert_res("Organization" in entry_types, "Bundle contains FHIR Organization (facilities)")
    assert_res("ServiceRequest" in entry_types, "Bundle contains FHIR ServiceRequest (referral & diagnostic)")
    assert_res("Encounter" in entry_types, "Bundle contains FHIR Encounter (attendance was recorded)")
    assert_res("DiagnosticReport" in entry_types, "Bundle contains FHIR DiagnosticReport")
    assert_res("Observation" in entry_types, "Bundle contains FHIR Observation (findings summary)")
    assert_res("Task" in entry_types, "Bundle contains FHIR Task (care coordination)")

    # Assert internal references resolve properly
    full_urls = {e["fullUrl"] for e in entries}
    encounter_res = next(e["resource"] for e in entries if e["resource"]["resourceType"] == "Encounter")
    assert_res(encounter_res["subject"]["reference"] in full_urls, "Encounter.subject resolves to Patient in bundle")
    assert_res(encounter_res["serviceProvider"]["reference"] in full_urls, "Encounter.serviceProvider resolves to Organization in bundle")

    print("\n" + "=" * 70)
    print("DEMO JOURNEY 100% COMPLETE & VERIFIED!")
    print("All clinical, operational, and interoperability workflows operational.")
    print("=" * 70)

if __name__ == "__main__":
    main()
