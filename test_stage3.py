"""CareBridge Stage 3 Frontend-Backend Integration Test Suite."""

import sys
from pathlib import Path

backend_dir = Path(__file__).resolve().parent / "backend"
sys.path.insert(0, str(backend_dir))

from fastapi.testclient import TestClient
from main import app

def run_integration_tests():
    print("=== STARTING STAGE 3 INTEGRATION VERIFICATION ===")

    with TestClient(app) as client:
        # 1. Verify CORS headers for localhost:5173
        r = client.options(
            "/api/referrals",
            headers={
                "Origin": "http://localhost:5173",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "content-type",
            },
        )
        assert r.headers.get("access-control-allow-origin") == "http://localhost:5173", (
            f"CORS header missing: {r.headers}"
        )
        print("PASS: CORS headers configured for http://localhost:5173")

        # 2. Test Patients Endpoint (as consumed by PatientsPage & CreateReferralModal)
        r = client.get("/api/patients", headers={"Origin": "http://localhost:5173"})
        assert r.status_code == 200
        patients = r.json()
        assert len(patients) >= 10
        for p in patients:
            assert "id" in p
            assert "synthetic_id" in p
            assert "name" in p
            assert "age" in p
            assert "sex" in p
            assert p["synthetic"] == "true"
        print(f"PASS: /api/patients returns {len(patients)} patients with all required UI fields")

        # 3. Test Facilities Endpoint (as consumed by FacilitiesPage & CreateReferralModal)
        r = client.get("/api/facilities", headers={"Origin": "http://localhost:5173"})
        assert r.status_code == 200
        facilities = r.json()
        assert len(facilities) >= 5
        for f in facilities:
            assert "id" in f
            assert "name" in f
            assert "facility_type" in f
            assert "capabilities" in f
            assert f["synthetic"] == "true"
        print(f"PASS: /api/facilities returns {len(facilities)} facilities with all required UI fields")

        # 4. Test Referrals Endpoint (as consumed by ReferralsPage & Dashboard)
        r = client.get("/api/referrals", headers={"Origin": "http://localhost:5173"})
        assert r.status_code == 200
        referrals = r.json()
        assert len(referrals) >= 4
        for ref in referrals:
            assert "id" in ref
            assert "patient_id" in ref
            assert "source_facility_id" in ref
            assert "destination_facility_id" in ref
            assert "reason" in ref
            assert "priority" in ref
            assert "status" in ref
        print(f"PASS: /api/referrals returns {len(referrals)} referrals with full status & priority")

        # 5. Test Frontend Create Referral Workflow Payload
        target_patient = patients[2]
        source_facility = facilities[0]
        dest_facility = facilities[2]

        frontend_payload = {
            "patient_id": target_patient["id"],
            "source_facility_id": source_facility["id"],
            "destination_facility_id": dest_facility["id"],
            "reason": "Suspected gestational diabetes with polyhydramnios on third trimester screening",
            "priority": "urgent",
            "event_id": "fe-test-uuid-999-aaa",
            "device_timestamp": "2026-11-27T14:55:00Z"
        }

        r = client.post("/api/referrals", json=frontend_payload, headers={"Origin": "http://localhost:5173"})
        assert r.status_code == 201, f"Create failed: {r.status_code} {r.text}"
        new_ref = r.json()
        assert new_ref["reason"] == frontend_payload["reason"]
        assert new_ref["patient"]["id"] == target_patient["id"]
        assert new_ref["source_facility"]["id"] == source_facility["id"]
        assert new_ref["destination_facility"]["id"] == dest_facility["id"]
        print(f"PASS: POST /api/referrals with frontend payload succeeded (ID: {new_ref['id']})")

        # 6. Test Timeline Fetch for New Referral
        r = client.get(f"/api/referrals/{new_ref['id']}/timeline", headers={"Origin": "http://localhost:5173"})
        assert r.status_code == 200
        timeline = r.json()
        assert len(timeline) >= 1
        assert timeline[0]["event_type"] == "ReferralCreated"
        assert timeline[0]["event_id"] == "fe-test-uuid-999-aaa"
        assert timeline[0]["server_sequence"] is not None
        print(f"PASS: GET /api/referrals/{{id}}/timeline returned initial event with sequence #{timeline[0]['server_sequence']}")

        # 7. Test Validation on Invalid Submissions (matching frontend validation checks)
        # 7a. Same source and destination
        invalid_same_fac = {
            "patient_id": target_patient["id"],
            "source_facility_id": source_facility["id"],
            "destination_facility_id": source_facility["id"],
            "reason": "Test same facility",
            "priority": "routine",
        }
        r = client.post("/api/referrals", json=invalid_same_fac)
        assert r.status_code == 400
        print("PASS: Rejection of identical source and destination (400 Bad Request)")

        # 7b. Invalid priority
        invalid_priority = {
            "patient_id": target_patient["id"],
            "source_facility_id": source_facility["id"],
            "destination_facility_id": dest_facility["id"],
            "reason": "Test priority",
            "priority": "invalid_priority_value",
        }
        r = client.post("/api/referrals", json=invalid_priority)
        assert r.status_code == 422
        print("PASS: Rejection of invalid priority format (422 Unprocessable Entity)")

    print("\n=== ALL STAGE 3 INTEGRATION TESTS PASSED! ===")

if __name__ == "__main__":
    run_integration_tests()
