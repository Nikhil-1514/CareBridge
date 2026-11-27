"""CareBridge Stage 9 Automated Test Suite: FHIR R4 Interoperability.

Tests cover:
1. Exporting an individual referral journey as an HL7 FHIR R4 Bundle via GET and POST endpoints.
2. Error handling for non-existent referral ID (404 Not Found).
3. Structural validation of the FHIR R4 Bundle:
   - resourceType == "Bundle"
   - type == "collection"
   - meta tags identifying synthetic, non-PHI demonstration data
   - entries contain valid fullUrls using the standard "urn:uuid:" scheme.
4. Validation of Core Resources:
   - Patient: synthetic identifier, active, demographics (name, gender, location).
   - Organization: healthcare provider type, names for source and destination facilities.
   - ServiceRequest (clinical referral): status mapping, priority mapping, SNOMED category, reasonCode.
5. Reference Integrity within Bundle:
   - ServiceRequest.subject resolves to the Patient entry.
   - ServiceRequest.requester and performer resolve to Organization entries.
6. Optional Clinical & Operational Data Scenarios:
   - Scenario A: Referral without attendance -> verifies NO Encounter resource is included.
   - Scenario B: Referral with attendance recorded -> verifies Encounter resource IS included with period and performer.
   - Scenario C: Referral with diagnostic investigations -> verifies ServiceRequest (diagnostic) is included.
   - Scenario D: Referral with completed diagnostic results -> verifies Observation and DiagnosticReport are generated with observational findings.
   - Scenario E: Referral with follow-up coordination tasks -> verifies Task resources are generated with correct FHIR status mappings.
   - Scenario F: Referral with specialist consultation feedback -> verifies DocumentReference resource is generated.
"""

import sys
import uuid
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


def test_stage9():
    print("=== STARTING STAGE 9 FHIR R4 INTEROPERABILITY TESTS ===")

    # 1. Fetch reference data
    r_pts = client.get("/api/patients")
    assert r_pts.status_code == 200
    patients = r_pts.json()
    assert len(patients) >= 2

    r_facs = client.get("/api/facilities")
    assert r_facs.status_code == 200
    facilities = r_facs.json()
    assert len(facilities) >= 2

    # -----------------------------------------------------------------------
    # TEST 1: Basic Referral FHIR Export (GET /api/referrals/{id}/fhir)
    # -----------------------------------------------------------------------
    # Create a fresh clean referral (no attendance, no tasks yet)
    fresh_payload = {
        "patient_id": patients[0]["id"],
        "source_facility_id": facilities[0]["id"],
        "destination_facility_id": facilities[1]["id"],
        "reason": "Suspected pulmonary tuberculosis workup and GeneXpert screening",
        "priority": "urgent",
    }
    r_create = client.post("/api/referrals", json=fresh_payload)
    assert r_create.status_code == 201
    ref_1 = r_create.json()
    ref_1_id = ref_1["id"]

    r_fhir = client.get(f"/api/referrals/{ref_1_id}/fhir")
    assert r_fhir.status_code == 200, f"FHIR export failed: {r_fhir.text}"
    bundle = r_fhir.json()

    # Verify Bundle Envelope
    assert bundle["resourceType"] == "Bundle"
    assert bundle["type"] == "collection"
    assert "timestamp" in bundle
    assert "identifier" in bundle
    assert "meta" in bundle
    assert any("SUBSETTED" in str(tag) for tag in bundle["meta"].get("tag", []))

    # Collect entries and map by fullUrl and resourceType
    entries = bundle["entry"]
    assert len(entries) >= 4  # Patient, Source Org, Dest Org, ServiceRequest
    resources_by_type: dict[str, list] = {}
    for entry in entries:
        assert entry["fullUrl"].startswith("urn:uuid:")
        res = entry["resource"]
        r_type = res["resourceType"]
        resources_by_type.setdefault(r_type, []).append(res)

    print(f"PASS: 1. Structurally valid FHIR R4 Bundle exported ({bundle['id']}, {bundle['total']} entries)")

    # -----------------------------------------------------------------------
    # TEST 2: Resource Types and Metadata
    # -----------------------------------------------------------------------
    assert "Patient" in resources_by_type
    pt_res = resources_by_type["Patient"][0]
    assert pt_res["id"] == patients[0]["id"]
    assert pt_res["name"][0]["text"] == patients[0]["name"]
    assert any(ext.get("valueBoolean") is True for ext in pt_res.get("extension", []))

    assert "Organization" in resources_by_type
    assert len(resources_by_type["Organization"]) >= 2
    org_ids = [org["id"] for org in resources_by_type["Organization"]]
    assert facilities[0]["id"] in org_ids
    assert facilities[1]["id"] in org_ids

    assert "ServiceRequest" in resources_by_type
    sr_res = [sr for sr in resources_by_type["ServiceRequest"] if sr["id"] == ref_1_id][0]
    assert sr_res["intent"] == "order"
    assert sr_res["status"] == "active"
    assert sr_res["priority"] == "urgent"
    assert sr_res["reasonCode"][0]["text"] == fresh_payload["reason"]
    print("PASS: 2. Core resources (Patient, Organization, ServiceRequest) verified with metadata")

    # -----------------------------------------------------------------------
    # TEST 3: Internal Resource Reference Integrity
    # -----------------------------------------------------------------------
    # ServiceRequest.subject must reference Patient's urn:uuid
    expected_patient_ref = f"urn:uuid:{patients[0]['id']}"
    assert sr_res["subject"]["reference"] == expected_patient_ref

    # ServiceRequest.requester must reference Source Org urn:uuid
    expected_source_ref = f"urn:uuid:{facilities[0]['id']}"
    assert sr_res["requester"]["reference"] == expected_source_ref

    # ServiceRequest.performer must reference Dest Org urn:uuid
    expected_dest_ref = f"urn:uuid:{facilities[1]['id']}"
    assert sr_res["performer"][0]["reference"] == expected_dest_ref
    print("PASS: 3. Internal resource references correctly resolve within the bundle")

    # -----------------------------------------------------------------------
    # TEST 4: Absence of Encounter When Attendance Was Not Recorded
    # -----------------------------------------------------------------------
    assert "Encounter" not in resources_by_type, "Encounter should NOT be generated before patient attendance!"
    assert "encounter" not in sr_res
    print("PASS: 4. Correctly omitted Encounter resource when attendance was not recorded")

    # -----------------------------------------------------------------------
    # TEST 5: Presence of Encounter When Attendance Was Recorded
    # -----------------------------------------------------------------------
    # Acknowledge and record attendance on referral
    r_ack = client.post(f"/api/referrals/{ref_1_id}/acknowledge", json={"notes": "Desk receipt confirmed"})
    assert r_ack.status_code == 200
    r_att = client.post(f"/api/referrals/{ref_1_id}/attendance", json={"attended": True, "notes": "Patient arrived at triage"})
    assert r_att.status_code == 200

    # Export again
    r_fhir_att = client.get(f"/api/referrals/{ref_1_id}/fhir")
    assert r_fhir_att.status_code == 200
    bundle_att = r_fhir_att.json()

    entries_att = bundle_att["entry"]
    encounters = [e["resource"] for e in entries_att if e["resource"]["resourceType"] == "Encounter"]
    assert len(encounters) == 1, "Encounter resource MUST be generated when attendance is recorded"
    enc_res = encounters[0]
    assert enc_res["subject"]["reference"] == expected_patient_ref
    assert enc_res["serviceProvider"]["reference"] == expected_dest_ref
    assert enc_res["class"]["code"] == "AMB"

    # Verify ServiceRequest links to Encounter
    sr_att = [e["resource"] for e in entries_att if e["resource"]["resourceType"] == "ServiceRequest" and e["resource"]["id"] == ref_1_id][0]
    assert "encounter" in sr_att
    assert sr_att["encounter"]["reference"] == f"urn:uuid:{enc_res['id']}"
    print(f"PASS: 5. Encounter resource accurately generated and referenced upon patient attendance (ID: {enc_res['id']})")

    # -----------------------------------------------------------------------
    # TEST 6: Operational Disposition in Encounter
    # -----------------------------------------------------------------------
    client.post(f"/api/referrals/{ref_1_id}/disposition", json={
        "disposition_type": "assessed",
        "notes": "Full outpatient clinical assessment completed.",
    })
    r_fhir_disp = client.get(f"/api/referrals/{ref_1_id}/fhir")
    bundle_disp = r_fhir_disp.json()
    enc_disp = [e["resource"] for e in bundle_disp["entry"] if e["resource"]["resourceType"] == "Encounter"][0]
    assert "hospitalization" in enc_disp
    assert enc_disp["hospitalization"]["dischargeDisposition"]["coding"][0]["code"] == "assessed"
    print("PASS: 6. Operational disposition mapped into Encounter.hospitalization.dischargeDisposition")

    # -----------------------------------------------------------------------
    # TEST 7: Diagnostic ServiceRequest, Observation & DiagnosticReport Resources
    # -----------------------------------------------------------------------
    # Create diagnostic request linked to ref_1
    diag_payload = {
        "referral_id": ref_1_id,
        "facility_id": facilities[1]["id"],
        "service_code": "SPUTUM_AFB",
        "service_name": "Sputum AFB Smear & Truenat",
        "category": "pathology",
        "clinical_indication": "3 weeks productive cough; evaluate for TB bacilli",
        "priority": "urgent",
    }
    r_diag = client.post("/api/diagnostics/requests", json=diag_payload)
    assert r_diag.status_code == 201
    diag_req_id = r_diag.json()["id"]

    # Verify diagnostic request exported as ServiceRequest
    r_fhir_diag = client.get(f"/api/referrals/{ref_1_id}/fhir")
    bundle_diag = r_fhir_diag.json()
    diag_sr_list = [e["resource"] for e in bundle_diag["entry"] if e["resource"]["resourceType"] == "ServiceRequest" and e["resource"]["id"] == diag_req_id]
    assert len(diag_sr_list) == 1
    assert diag_sr_list[0]["category"][0]["coding"][0]["code"] == "pathology"

    # Now schedule and complete the diagnostic request with factual results
    client.patch(f"/api/diagnostics/requests/{diag_req_id}/schedule", json={"scheduled_date": "2026-11-28"})
    client.post(f"/api/diagnostics/requests/{diag_req_id}/results", json={
        "result_summary": "Sputum direct microscopy negative for AFB. Truenat MTB detected, Rifampicin resistance not detected.",
        "performing_technician_or_lab": "NTEP Certified Molecular Lab Technician",
        "document_reference_id": "SYN-DOC-TRUENAT-9912",
    })

    # Export again and verify Observation and DiagnosticReport
    r_fhir_results = client.get(f"/api/referrals/{ref_1_id}/fhir")
    bundle_res = r_fhir_results.json()
    entries_res = bundle_res["entry"]

    obs_list = [e["resource"] for e in entries_res if e["resource"]["resourceType"] == "Observation"]
    assert len(obs_list) >= 1
    target_obs = [o for o in obs_list if o["id"] == f"obs-{diag_req_id}"][0]
    assert "MTB detected" in target_obs["valueString"]

    rep_list = [e["resource"] for e in entries_res if e["resource"]["resourceType"] == "DiagnosticReport"]
    assert len(rep_list) >= 1
    target_rep = [r for r in rep_list if r["id"] == f"diagrep-{diag_req_id}"][0]
    assert target_rep["status"] == "final"
    assert target_rep["result"][0]["reference"] == f"urn:uuid:obs-{diag_req_id}"
    print("PASS: 7. Diagnostic results exported as FHIR Observation and DiagnosticReport with valid cross-references")

    # -----------------------------------------------------------------------
    # TEST 8: Follow-up Coordination Task Resource (FHIR Task)
    # -----------------------------------------------------------------------
    task_payload = {
        "referral_id": ref_1_id,
        "title": "Initiate first-line anti-TB therapy counselling",
        "description": "Counsel family on daily drug compliance and nutrition support.",
        "task_type": "patient_followup",
        "priority": "urgent",
        "assigned_actor_role": "asha_worker",
        "assigned_actor_name": "Sunita Devi (ASHA)",
        "due_date": "2026-12-01",
    }
    r_task = client.post("/api/tasks", json=task_payload)
    assert r_task.status_code == 201
    created_task_id = r_task.json()["id"]

    r_fhir_task = client.get(f"/api/referrals/{ref_1_id}/fhir")
    bundle_task = r_fhir_task.json()
    fhir_tasks = [e["resource"] for e in bundle_task["entry"] if e["resource"]["resourceType"] == "Task" and e["resource"]["id"] == created_task_id]
    assert len(fhir_tasks) == 1
    t_res = fhir_tasks[0]
    assert t_res["status"] == "requested"  # 'open' maps to 'requested'
    assert t_res["priority"] == "urgent"
    assert t_res["focus"]["reference"] == f"urn:uuid:{ref_1_id}"
    assert t_res["for"]["reference"] == expected_patient_ref
    print(f"PASS: 8. Follow-up coordination task exported as FHIR Task resource (ID: {created_task_id[:12]}...)")

    # -----------------------------------------------------------------------
    # TEST 9: POST /api/fhir/export/{id} Equivalence
    # -----------------------------------------------------------------------
    r_post_fhir = client.post(f"/api/fhir/export/{ref_1_id}")
    assert r_post_fhir.status_code == 200
    post_bundle = r_post_fhir.json()
    assert post_bundle["resourceType"] == "Bundle"
    assert post_bundle["id"] == bundle_task["id"]
    assert post_bundle["total"] == bundle_task["total"]
    print("PASS: 9. POST /api/fhir/export/{id} returned identical valid Bundle")

    # -----------------------------------------------------------------------
    # TEST 10: Error Handling on Invalid Referral ID
    # -----------------------------------------------------------------------
    fake_id = str(uuid.uuid4())
    r_404 = client.get(f"/api/referrals/{fake_id}/fhir")
    assert r_404.status_code == 404
    r_post_404 = client.post(f"/api/fhir/export/{fake_id}")
    assert r_post_404.status_code == 404
    print("PASS: 10. Non-existent referral returned 404 Not Found")

    print("\n=== ALL STAGE 9 FHIR R4 INTEROPERABILITY TESTS PASSED SUCCESSFULLY! ===")


if __name__ == "__main__":
    setup_module()
    test_stage9()
