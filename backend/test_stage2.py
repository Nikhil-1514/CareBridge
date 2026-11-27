"""CareBridge Stage 2 verification test suite."""

import os
import sys
from pathlib import Path

# Add backend directory to path
backend_dir = Path(__file__).resolve().parent
sys.path.insert(0, str(backend_dir))

# Remove old db if exists for clean test run
db_path = backend_dir / "carebridge.db"
if db_path.exists():
    os.remove(db_path)

from fastapi.testclient import TestClient
from database import engine, Base, Session
from seed import seed_if_empty
from models import Patient, Facility, Referral, ReferralEvent
from main import app

def run_tests():
    print("=== STARTING STAGE 2 VERIFICATION ===")

    # 1. Start application with TestClient (triggers lifespan: create_all + seed_if_empty)
    with TestClient(app) as client:
        # Test Root and Health
        r = client.get("/")
        assert r.status_code == 200, f"Root failed: {r.status_code}"
        assert r.json()["status"] == "running"
        print("PASS: GET /")

        r = client.get("/health")
        assert r.status_code == 200, f"Health failed: {r.status_code}"
        assert r.json()["status"] == "healthy"
        print("PASS: GET /health")

        # Test Patients
        r = client.get("/api/patients")
        assert r.status_code == 200
        patients = r.json()
        assert len(patients) == 10, f"Expected 10 patients, got {len(patients)}"
        print(f"PASS: GET /api/patients -> {len(patients)} patients")
        p1 = patients[0]
        assert "synthetic_id" in p1
        assert p1["synthetic"] == "true"
        print(f"  Sample patient: {p1['synthetic_id']} - {p1['name']} ({p1['village']})")

        # GET single patient by ID and by synthetic_id
        r = client.get(f"/api/patients/{p1['id']}")
        assert r.status_code == 200
        assert r.json()["name"] == p1["name"]
        print(f"PASS: GET /api/patients/{{id}} (by UUID)")

        r = client.get(f"/api/patients/{p1['synthetic_id']}")
        assert r.status_code == 200
        assert r.json()["id"] == p1["id"]
        print(f"PASS: GET /api/patients/{{synthetic_id}} (by synthetic_id)")

        r = client.get("/api/patients/non-existent-uuid")
        assert r.status_code == 404
        print("PASS: GET /api/patients/{id} (404 on invalid ID)")

        # Test Facilities
        r = client.get("/api/facilities")
        assert r.status_code == 200
        facilities = r.json()
        assert len(facilities) == 5, f"Expected 5 facilities, got {len(facilities)}"
        print(f"PASS: GET /api/facilities -> {len(facilities)} facilities")
        f1 = facilities[0]
        print(f"  Sample facility: {f1['name']} ({f1['facility_type']}, {f1['district']})")

        r = client.get(f"/api/facilities/{f1['id']}")
        assert r.status_code == 200
        assert r.json()["name"] == f1["name"]
        print("PASS: GET /api/facilities/{id}")

        r = client.get("/api/facilities/invalid-fac-id")
        assert r.status_code == 404
        print("PASS: GET /api/facilities/{id} (404 on invalid ID)")

        # Test Referrals List
        r = client.get("/api/referrals")
        assert r.status_code == 200
        referrals = r.json()
        assert len(referrals) >= 4, f"Expected >= 4 referrals, got {len(referrals)}"
        print(f"PASS: GET /api/referrals -> {len(referrals)} referrals")

        ref1 = referrals[0]
        r = client.get(f"/api/referrals/{ref1['id']}")
        assert r.status_code == 200
        detail = r.json()
        assert detail["patient"] is not None
        assert detail["source_facility"] is not None
        assert detail["destination_facility"] is not None
        print(f"PASS: GET /api/referrals/{{id}} (with patient & facility details)")

        r = client.get("/api/referrals/non-existent-ref")
        assert r.status_code == 404
        print("PASS: GET /api/referrals/{id} (404 on invalid ID)")

        # Test Timeline
        r = client.get(f"/api/referrals/{ref1['id']}/timeline")
        assert r.status_code == 200
        events = r.json()
        assert len(events) >= 1
        print(f"PASS: GET /api/referrals/{{id}}/timeline -> {len(events)} event(s)")
        print(f"  First event: {events[0]['event_type']} seq={events[0]['server_sequence']}")

        # Test Referral Creation - Valid
        new_ref_payload = {
            "patient_id": patients[1]["id"],
            "source_facility_id": facilities[0]["id"],
            "destination_facility_id": facilities[2]["id"],
            "reason": "Suspected diabetic nephropathy needing specialist nephrology consultation",
            "priority": "urgent",
            "event_id": "test-client-event-uuid-001"
        }
        r = client.post("/api/referrals", json=new_ref_payload)
        assert r.status_code == 201, f"Failed create: {r.status_code} {r.text}"
        created_ref = r.json()
        new_ref_id = created_ref["id"]
        assert created_ref["status"] == "created"
        assert created_ref["patient"]["id"] == patients[1]["id"]
        assert created_ref["source_facility"]["id"] == facilities[0]["id"]
        assert created_ref["destination_facility"]["id"] == facilities[2]["id"]
        print(f"PASS: POST /api/referrals (created referral {new_ref_id})")

        # Verify initial event created in timeline
        r = client.get(f"/api/referrals/{new_ref_id}/timeline")
        assert r.status_code == 200
        new_timeline = r.json()
        assert len(new_timeline) == 1
        assert new_timeline[0]["event_type"] == "ReferralCreated"
        assert new_timeline[0]["event_id"] == "test-client-event-uuid-001"
        print(f"PASS: Referral timeline created atomically (event_id={new_timeline[0]['event_id']})")

        # Test Idempotency with same event_id
        r_idem = client.post("/api/referrals", json=new_ref_payload)
        assert r_idem.status_code == 201 or r_idem.status_code == 200
        assert r_idem.json()["id"] == new_ref_id
        print("PASS: POST /api/referrals idempotent retry returns existing referral")

        # Test Referral Creation - Invalid Patient
        bad_patient_payload = {
            "patient_id": "00000000-0000-0000-0000-999999999999",
            "source_facility_id": facilities[0]["id"],
            "destination_facility_id": facilities[2]["id"],
            "reason": "Test fail",
            "priority": "routine"
        }
        r = client.post("/api/referrals", json=bad_patient_payload)
        assert r.status_code == 404
        assert "Patient" in r.json()["detail"]
        print("PASS: POST /api/referrals (404 on nonexistent patient)")

        # Test Referral Creation - Invalid Source Facility
        bad_src_payload = {
            "patient_id": patients[0]["id"],
            "source_facility_id": "00000000-0000-0000-0000-999999999999",
            "destination_facility_id": facilities[2]["id"],
            "reason": "Test fail",
            "priority": "routine"
        }
        r = client.post("/api/referrals", json=bad_src_payload)
        assert r.status_code == 404
        assert "Source facility" in r.json()["detail"]
        print("PASS: POST /api/referrals (404 on nonexistent source facility)")

        # Test Referral Creation - Invalid Destination Facility
        bad_dst_payload = {
            "patient_id": patients[0]["id"],
            "source_facility_id": facilities[0]["id"],
            "destination_facility_id": "00000000-0000-0000-0000-999999999999",
            "reason": "Test fail",
            "priority": "routine"
        }
        r = client.post("/api/referrals", json=bad_dst_payload)
        assert r.status_code == 404
        assert "Destination facility" in r.json()["detail"]
        print("PASS: POST /api/referrals (404 on nonexistent destination facility)")

        # Test Referral Creation - Same source and destination
        same_fac_payload = {
            "patient_id": patients[0]["id"],
            "source_facility_id": facilities[0]["id"],
            "destination_facility_id": facilities[0]["id"],
            "reason": "Test fail",
            "priority": "routine"
        }
        r = client.post("/api/referrals", json=same_fac_payload)
        assert r.status_code == 400
        print("PASS: POST /api/referrals (400 on identical source & destination)")

    # 2. Test Persistence and Idempotent Seeding Across App Restart
    print("\n--- Testing Persistence & Restart ---")
    with TestClient(app) as client2:
        r = client2.get("/api/patients")
        assert r.status_code == 200
        # Seed must NOT have duplicated
        assert len(r.json()) == 10, f"Expected 10 patients on restart, got {len(r.json())}"
        print(f"PASS: Seed data not duplicated on restart ({len(r.json())} patients)")

        # The newly created referral must persist!
        r = client2.get(f"/api/referrals/{new_ref_id}")
        assert r.status_code == 200
        assert r.json()["id"] == new_ref_id
        print(f"PASS: Referral {new_ref_id} persisted across client restart")

    print("\n=== ALL STAGE 2 TESTS PASSED SUCCESSFULLY! ===")

if __name__ == "__main__":
    run_tests()
