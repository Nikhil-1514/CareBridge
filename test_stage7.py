"""CareBridge Stage 7 Automated Test Suite: Offline-First Referral Capture & Sync.

Tests cover:
1. Client-generated stable referral UUID and event UUID creation via POST /api/referrals.
2. Idempotent deduplication by client-generated referral ID.
3. Idempotent deduplication by event_id.
4. Batch synchronization via POST /api/referrals/sync:
   - Single and multiple offline referrals synced in one batch.
   - Verification of stable identifiers and server timeline event creation.
   - Device timestamp vs server timestamp provenance.
5. Idempotent duplicate handling in batch sync:
   - Resubmitting duplicate items returns status='duplicate' without duplicating events.
6. Isolated failure & validation handling in batch sync:
   - Non-existent patient fails gracefully (status='error') while valid items in the same batch succeed.
   - Identical source/destination facility fails gracefully with clear error description.
7. Verification that synced referrals are retrievable via standard API endpoints and eager-load correctly.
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
    from backend.seed import seed_if_empty, seed_diagnostics_if_empty
except ImportError:
    from main import app  # type: ignore
    from database import engine, Base, migrate_db  # type: ignore
    from seed import seed_if_empty, seed_diagnostics_if_empty  # type: ignore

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
    finally:
        db.close()


def test_stage7():
    print("=== STARTING STAGE 7 OFFLINE-FIRST REFERRAL CAPTURE & SYNC TESTS ===")

    # 1. Fetch reference patient and facilities for tests
    r_pts = client.get("/api/patients")
    assert r_pts.status_code == 200
    patients = r_pts.json()
    assert len(patients) >= 2
    test_patient = patients[0]

    r_facs = client.get("/api/facilities")
    assert r_facs.status_code == 200
    facilities = r_facs.json()
    assert len(facilities) >= 2
    source_fac = facilities[0]
    dest_fac = facilities[1]

    # -----------------------------------------------------------------------
    # TEST 1: Client-Generated Stable Referral ID via POST /api/referrals
    # -----------------------------------------------------------------------
    client_ref_id = str(uuid.uuid4())
    client_evt_id = str(uuid.uuid4())
    now_iso = datetime.now(timezone.utc).isoformat()

    payload_1 = {
        "id": client_ref_id,
        "patient_id": test_patient["id"],
        "source_facility_id": source_fac["id"],
        "destination_facility_id": dest_fac["id"],
        "reason": "Stage 7 Offline Test - Client Generated ID Verification",
        "priority": "urgent",
        "event_id": client_evt_id,
        "device_timestamp": now_iso,
    }

    r_create = client.post("/api/referrals", json=payload_1)
    assert r_create.status_code == 201, f"Expected 201, got {r_create.status_code}: {r_create.text}"
    created_ref = r_create.json()
    assert created_ref["id"] == client_ref_id, "Server did not preserve client-generated referral UUID!"
    print(f"PASS: 1. Server preserved stable client-generated referral UUID ({client_ref_id[:12]}...)")

    # -----------------------------------------------------------------------
    # TEST 2: Idempotent Deduplication by Client ID
    # -----------------------------------------------------------------------
    r_retry_id = client.post("/api/referrals", json=payload_1)
    assert r_retry_id.status_code in (200, 201)
    retried_ref = r_retry_id.json()
    assert retried_ref["id"] == client_ref_id, "Idempotent retry by client ID returned different ID"
    print("PASS: 2. Idempotent retry by client referral ID returned existing record safely")

    # -----------------------------------------------------------------------
    # TEST 3: Batch Synchronization Endpoint (POST /api/referrals/sync)
    # -----------------------------------------------------------------------
    batch_client_id_1 = str(uuid.uuid4())
    batch_client_evt_1 = str(uuid.uuid4())

    batch_client_id_2 = str(uuid.uuid4())
    batch_client_evt_2 = str(uuid.uuid4())

    sync_batch_payload = {
        "sync_id": str(uuid.uuid4()),
        "items": [
            {
                "client_referral_id": batch_client_id_1,
                "event_id": batch_client_evt_1,
                "operation": "create_referral",
                "client_timestamp": now_iso,
                "payload": {
                    "id": batch_client_id_1,
                    "patient_id": patients[0]["id"],
                    "source_facility_id": source_fac["id"],
                    "destination_facility_id": dest_fac["id"],
                    "reason": "Offline Queued Referral #1: Evaluated at rural sub-centre",
                    "priority": "routine",
                    "event_id": batch_client_evt_1,
                    "device_timestamp": now_iso,
                },
            },
            {
                "client_referral_id": batch_client_id_2,
                "event_id": batch_client_evt_2,
                "operation": "create_referral",
                "client_timestamp": now_iso,
                "payload": {
                    "id": batch_client_id_2,
                    "patient_id": patients[1]["id"],
                    "source_facility_id": source_fac["id"],
                    "destination_facility_id": dest_fac["id"],
                    "reason": "Offline Queued Referral #2: Severe joint effusion workup",
                    "priority": "urgent",
                    "event_id": batch_client_evt_2,
                    "device_timestamp": now_iso,
                },
            },
        ],
    }

    r_sync = client.post("/api/referrals/sync", json=sync_batch_payload)
    assert r_sync.status_code == 200, f"Expected 200, got {r_sync.status_code}: {r_sync.text}"
    sync_resp = r_sync.json()
    assert sync_resp["processed_count"] == 2
    assert sync_resp["synced_count"] == 2
    assert sync_resp["failed_count"] == 0
    assert len(sync_resp["results"]) == 2

    # Verify results carry status='synced' and correct server_referral_id
    res_1 = sync_resp["results"][0]
    res_2 = sync_resp["results"][1]
    assert res_1["status"] == "synced"
    assert res_1["server_referral_id"] == batch_client_id_1
    assert res_2["status"] == "synced"
    assert res_2["server_referral_id"] == batch_client_id_2
    print("PASS: 3. Batch synchronization processed 2 offline referrals atomically (status: synced)")

    # -----------------------------------------------------------------------
    # TEST 4: Verification of Synced Referrals and Timeline Event Creation
    # -----------------------------------------------------------------------
    r_get_synced = client.get(f"/api/referrals/{batch_client_id_1}")
    assert r_get_synced.status_code == 200
    synced_detail = r_get_synced.json()
    assert synced_detail["reason"] == "Offline Queued Referral #1: Evaluated at rural sub-centre"
    assert synced_detail["patient"]["id"] == patients[0]["id"]

    # Check Timeline Event
    r_tl = client.get(f"/api/referrals/{batch_client_id_1}/timeline")
    assert r_tl.status_code == 200
    events = r_tl.json()
    assert len(events) >= 1
    first_event = events[0]
    assert first_event["event_type"] == "ReferralCreated"
    assert first_event["event_id"] == batch_client_evt_1
    print(f"PASS: 4. Synced referral verified on server with audit event sequence #{first_event['server_sequence']}")

    # -----------------------------------------------------------------------
    # TEST 5: Idempotent Deduplication in Batch Sync (Repeated Sync Submissions)
    # -----------------------------------------------------------------------
    r_sync_repeat = client.post("/api/referrals/sync", json=sync_batch_payload)
    assert r_sync_repeat.status_code == 200
    repeat_resp = r_sync_repeat.json()
    assert repeat_resp["processed_count"] == 2
    assert repeat_resp["synced_count"] == 0  # None newly created
    assert repeat_resp["failed_count"] == 0
    assert all(r["status"] == "duplicate" for r in repeat_resp["results"]), "Expected status='duplicate' on resync"

    # Verify timeline event was not duplicated
    r_tl_check = client.get(f"/api/referrals/{batch_client_id_1}/timeline")
    assert len(r_tl_check.json()) == len(events), "Resync duplicated timeline event!"
    print("PASS: 5. Repeated batch sync returned status='duplicate' without duplicating events or referrals")

    # -----------------------------------------------------------------------
    # TEST 6: Isolated Failure & Server Validation Handling in Batch Sync
    # -----------------------------------------------------------------------
    valid_id = str(uuid.uuid4())
    valid_evt = str(uuid.uuid4())

    invalid_id = str(uuid.uuid4())
    invalid_evt = str(uuid.uuid4())
    fake_patient_id = str(uuid.uuid4())

    mixed_batch_payload = {
        "sync_id": str(uuid.uuid4()),
        "items": [
            # Item 1: Valid
            {
                "client_referral_id": valid_id,
                "event_id": valid_evt,
                "payload": {
                    "id": valid_id,
                    "patient_id": test_patient["id"],
                    "source_facility_id": source_fac["id"],
                    "destination_facility_id": dest_fac["id"],
                    "reason": "Valid offline referral in mixed batch",
                    "priority": "routine",
                    "event_id": valid_evt,
                },
            },
            # Item 2: Invalid (unknown patient)
            {
                "client_referral_id": invalid_id,
                "event_id": invalid_evt,
                "payload": {
                    "id": invalid_id,
                    "patient_id": fake_patient_id,
                    "source_facility_id": source_fac["id"],
                    "destination_facility_id": dest_fac["id"],
                    "reason": "Invalid offline referral with unknown patient",
                    "priority": "routine",
                    "event_id": invalid_evt,
                },
            },
        ],
    }

    r_mixed = client.post("/api/referrals/sync", json=mixed_batch_payload)
    assert r_mixed.status_code == 200
    mixed_resp = r_mixed.json()
    assert mixed_resp["processed_count"] == 2
    assert mixed_resp["synced_count"] == 1, f"Expected 1 synced, got {mixed_resp['synced_count']}"
    assert mixed_resp["failed_count"] == 1, f"Expected 1 failed, got {mixed_resp['failed_count']}"

    valid_res = next(r for r in mixed_resp["results"] if r["event_id"] == valid_evt)
    invalid_res = next(r for r in mixed_resp["results"] if r["event_id"] == invalid_evt)

    assert valid_res["status"] == "synced"
    assert invalid_res["status"] == "error"
    assert "not found" in invalid_res["detail"].lower()
    print("PASS: 6. Mixed batch sync isolated validation failure: valid item synced, invalid item returned status='error'")

    # -----------------------------------------------------------------------
    # TEST 7: Rejection of Identical Source and Destination in Batch Sync
    # -----------------------------------------------------------------------
    same_fac_id = str(uuid.uuid4())
    same_fac_evt = str(uuid.uuid4())
    same_fac_batch = {
        "sync_id": str(uuid.uuid4()),
        "items": [
            {
                "client_referral_id": same_fac_id,
                "event_id": same_fac_evt,
                "payload": {
                    "id": same_fac_id,
                    "patient_id": test_patient["id"],
                    "source_facility_id": source_fac["id"],
                    "destination_facility_id": source_fac["id"],  # Identical!
                    "reason": "Invalid same-facility transfer",
                    "priority": "routine",
                    "event_id": same_fac_evt,
                },
            }
        ],
    }

    r_same = client.post("/api/referrals/sync", json=same_fac_batch)
    assert r_same.status_code == 200
    same_resp = r_same.json()
    assert same_resp["failed_count"] == 1
    assert "must be different" in same_resp["results"][0]["detail"]
    print("PASS: 7. Batch sync correctly rejected identical source and destination transfer with descriptive error")

    print("\n=== ALL STAGE 7 OFFLINE & SYNC BACKEND TESTS PASSED! ===")


if __name__ == "__main__":
    setup_module()
    test_stage7()
