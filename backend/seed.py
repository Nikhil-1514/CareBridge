"""Synthetic seed data – loaded once if the database is empty.

All patient names, phone numbers, clinical contexts, and facilities are entirely fictional.
No real patient or clinical data is used.
"""

import uuid
from datetime import datetime, timezone
from sqlalchemy.orm import Session
from models import (
    Patient,
    Facility,
    Referral,
    ReferralEvent,
    SpecialistResponse,
    DiagnosticCapability,
    DiagnosticAvailabilityReport,
    DiagnosticRequest,
    FollowUpTask,
)


def _id(n: int) -> str:
    """Deterministic UUID so initial seed identifiers remain stable across runs."""
    return str(uuid.UUID(int=n))


def _utcnow():
    return datetime.now(timezone.utc)


PATIENT_DATA = [
    {
        "id": _id(1),
        "synthetic_id": "SYN-PAT-0001",
        "name": "Ananya Devi",
        "age": 34,
        "sex": "F",
        "phone": "+91-91234-00001",
        "village": "Rampur",
        "clinical_notes": "Recurrent right upper quadrant abdominal pain; needs ultrasound evaluation to rule out cholelithiasis.",
    },
    {
        "id": _id(2),
        "synthetic_id": "SYN-PAT-0002",
        "name": "Rajesh Kumar",
        "age": 52,
        "sex": "M",
        "phone": "+91-91234-00002",
        "village": "Sundarpur",
        "clinical_notes": "Uncontrolled essential hypertension (160/100 mmHg) despite dual therapy; specialist medication review requested.",
    },
    {
        "id": _id(3),
        "synthetic_id": "SYN-PAT-0003",
        "name": "Meena Bai",
        "age": 28,
        "sex": "F",
        "phone": "+91-91234-00003",
        "village": "Lakhipur",
        "clinical_notes": "High-risk pregnancy (28 weeks, prior C-section, borderline gestational hypertension); requires specialist antenatal supervision.",
    },
    {
        "id": _id(4),
        "synthetic_id": "SYN-PAT-0004",
        "name": "Suresh Yadav",
        "age": 65,
        "sex": "M",
        "phone": "+91-91234-00004",
        "village": "Dhanora",
        "clinical_notes": "Chronic productive cough > 3 weeks, evening fever, weight loss; referral for sputum smear and chest X-ray screening.",
    },
    {
        "id": _id(5),
        "synthetic_id": "SYN-PAT-0005",
        "name": "Priya Sharma",
        "age": 8,
        "sex": "F",
        "phone": "+91-91234-00005",
        "village": "Kamalapur",
        "clinical_notes": "Recurrent episodes of fatigue, pallor, mild splenomegaly; paediatric referral for complete blood count and haemoglobin electrophoresis.",
    },
    {
        "id": _id(6),
        "synthetic_id": "SYN-PAT-0006",
        "name": "Mohammad Irfan",
        "age": 45,
        "sex": "M",
        "phone": "+91-91234-00006",
        "village": "Barauli",
        "clinical_notes": "Type 2 diabetes with non-healing plantar ulcer right foot (Grade 2 Wagner); requires surgical debridement and glycemic stabilization.",
    },
    {
        "id": _id(7),
        "synthetic_id": "SYN-PAT-0007",
        "name": "Lakshmi Patel",
        "age": 70,
        "sex": "F",
        "phone": "+91-91234-00007",
        "village": "Mohana",
        "clinical_notes": "Progressive painless diminution of vision in both eyes (R > L); evaluation for senile cataract surgery.",
    },
    {
        "id": _id(8),
        "synthetic_id": "SYN-PAT-0008",
        "name": "Arvind Singh",
        "age": 40,
        "sex": "M",
        "phone": "+91-91234-00008",
        "village": "Narsinghpur",
        "clinical_notes": "Exertional retrosternal chest heaviness radiating to left shoulder; urgent ECG and cardiologist evaluation required.",
    },
    {
        "id": _id(9),
        "synthetic_id": "SYN-PAT-0009",
        "name": "Fatima Begum",
        "age": 22,
        "sex": "F",
        "phone": "+91-91234-00009",
        "village": "Bhimpur",
        "clinical_notes": "Severe microcytic anaemia (Hb 6.8 g/dL) with lethargy and dyspnea on exertion; IV iron sucrose or transfusion workup required.",
    },
    {
        "id": _id(10),
        "synthetic_id": "SYN-PAT-0010",
        "name": "Dinesh Meena",
        "age": 55,
        "sex": "M",
        "phone": "+91-91234-000010",
        "village": "Khandwa",
        "clinical_notes": "Bilateral knee joint pain, morning stiffness > 45 mins, joint effusion; referral to rheumatology / orthopaedics.",
    },
]

FACILITY_DATA = [
    {
        "id": _id(101),
        "name": "Rampur Primary Health Centre",
        "facility_type": "PHC",
        "district": "Rampur",
        "contact": "+91-0510-2200001",
        "capabilities": "Outpatient clinic, basic immunisation, normal delivery, routine blood & urine tests, referral triage.",
    },
    {
        "id": _id(102),
        "name": "Sundarpur Health & Wellness Sub-Centre",
        "facility_type": "HSC",
        "district": "Sundarpur",
        "contact": "+91-0510-2200002",
        "capabilities": "First-aid, NCD screening, maternal & child health outreach, community referral initiation.",
    },
    {
        "id": _id(103),
        "name": "District Hospital Lakhimpur",
        "facility_type": "DH",
        "district": "Lakhimpur",
        "contact": "+91-0510-2200003",
        "capabilities": "200-bed secondary care, general surgery, obstetrics, cardiology, ICU, blood bank, digital radiography, ultrasonography, 24x7 emergency.",
    },
    {
        "id": _id(104),
        "name": "Community Health Centre Dhanora",
        "facility_type": "CHC",
        "district": "Dhanora",
        "contact": "+91-0510-2200004",
        "capabilities": "30-bed inpatient, emergency obstetrics, basic X-ray, microscopy lab, 24-hour delivery point.",
    },
    {
        "id": _id(105),
        "name": "Sub-District Hospital Kamalapur",
        "facility_type": "SDH",
        "district": "Kamalapur",
        "contact": "+91-0510-2200005",
        "capabilities": "100-bed specialist facility, paediatrics, general surgery, orthopaedics, ultrasound, diagnostic pathology.",
    },
]

REFERRAL_DATA = [
    {
        "id": _id(201),
        "patient_id": _id(1),
        "source_facility_id": _id(101),
        "destination_facility_id": _id(103),
        "reason": "Ultrasound evaluation for recurrent right upper quadrant abdominal pain",
        "priority": "routine",
        "status": "created",
    },
    {
        "id": _id(202),
        "patient_id": _id(3),
        "source_facility_id": _id(101),
        "destination_facility_id": _id(105),
        "reason": "High-risk pregnancy (28 weeks, prior C-section) requiring specialist antenatal supervision",
        "priority": "urgent",
        "status": "awaiting_ack",
    },
    {
        "id": _id(203),
        "patient_id": _id(4),
        "source_facility_id": _id(104),
        "destination_facility_id": _id(103),
        "reason": "Chronic productive cough and weight loss – TB screening and digital chest X-ray",
        "priority": "urgent",
        "status": "acknowledged",
    },
    {
        "id": _id(204),
        "patient_id": _id(8),
        "source_facility_id": _id(102),
        "destination_facility_id": _id(103),
        "reason": "Exertional chest heaviness – urgent ECG and cardiologist evaluation",
        "priority": "emergency",
        "status": "awaiting_feedback",
    },
]

EVENT_DATA = [
    {
        "referral_id": _id(201),
        "event_id": _id(301),
        "event_type": "ReferralCreated",
        "description": "Referral initiated by Medical Officer at Rampur PHC for ultrasound evaluation.",
        "server_sequence": 1,
    },
    {
        "referral_id": _id(202),
        "event_id": _id(302),
        "event_type": "ReferralCreated",
        "description": "Referral drafted for high-risk pregnancy ANC specialist consult.",
        "server_sequence": 2,
    },
    {
        "referral_id": _id(203),
        "event_id": _id(303),
        "event_type": "ReferralCreated",
        "description": "Referral created for suspected pulmonary TB workup.",
        "server_sequence": 3,
    },
    {
        "referral_id": _id(203),
        "event_id": _id(304),
        "event_type": "FacilityAcked",
        "description": "District Hospital Lakhimpur desk acknowledged referral and verified arrival window.",
        "server_sequence": 4,
    },
    {
        "referral_id": _id(204),
        "event_id": _id(305),
        "event_type": "ReferralCreated",
        "description": "Emergency referral for acute cardiac workup initiated from HSC.",
        "server_sequence": 5,
    },
    {
        "referral_id": _id(204),
        "event_id": _id(306),
        "event_type": "FacilityAcked",
        "description": "District Hospital Lakhimpur Emergency desk acknowledged patient inbound.",
        "server_sequence": 6,
    },
]


def seed_if_empty(db):
    """Insert synthetic seed data only when the patients table is empty."""
    if db.query(Patient).first() is not None:
        return False  # Already seeded, do nothing

    now = _utcnow()

    # 1. Patients
    for p in PATIENT_DATA:
        db.add(Patient(**p, created_at=now, synthetic="true"))

    # 2. Facilities
    for f in FACILITY_DATA:
        db.add(Facility(**f, synthetic="true"))

    db.flush()

    # 3. Referrals
    for r in REFERRAL_DATA:
        db.add(Referral(**r, created_at=now, updated_at=now, synthetic="true"))

    db.flush()

    # 4. Events
    for e in EVENT_DATA:
        db.add(
            ReferralEvent(
                referral_id=e["referral_id"],
                event_id=e["event_id"],
                event_type=e["event_type"],
                description=e["description"],
                device_timestamp=now,
                server_timestamp=now,
                server_sequence=e["server_sequence"],
            )
        )

    db.commit()
    return True


# ---------------------------------------------------------------------------
# Stage 6: Synthetic Diagnostic Data
# ---------------------------------------------------------------------------
DIAGNOSTIC_CAPABILITY_DATA = [
    # District Hospital Lakhimpur (_id(103))
    {"id": _id(401), "facility_id": _id(103), "service_code": "USG_ABDOMEN", "service_name": "Ultrasound Abdomen & Pelvis", "category": "radiology", "description": "High-resolution abdominal & pelvic sonography for hepatobiliary, renal, and obstetric evaluation."},
    {"id": _id(402), "facility_id": _id(103), "service_code": "CHEST_XRAY", "service_name": "Digital Chest Radiography", "category": "radiology", "description": "Digital PA view chest radiography for pulmonary and cardiac screening."},
    {"id": _id(403), "facility_id": _id(103), "service_code": "ECG_12LEAD", "service_name": "12-Lead Electrocardiogram", "category": "cardiology", "description": "Standard resting 12-lead ECG with rhythm strip."},
    {"id": _id(404), "facility_id": _id(103), "service_code": "CBC", "service_name": "Complete Blood Count", "category": "laboratory", "description": "Automated 5-part hematology analyzer (Hb, TLC, DLC, Platelet count, RBC indices)."},
    {"id": _id(405), "facility_id": _id(103), "service_code": "RFP_KFT", "service_name": "Renal Function Panel", "category": "laboratory", "description": "Serum Creatinine, Urea, Uric acid, and Electrolytes (Na+, K+)."},
    {"id": _id(406), "facility_id": _id(103), "service_code": "SPUTUM_AFB", "service_name": "Sputum AFB Smear & Truenat", "category": "pathology", "description": "Direct smear microscopy and molecular Truenat testing for TB screening."},

    # Sub-District Hospital Kamalapur (_id(105))
    {"id": _id(407), "facility_id": _id(105), "service_code": "USG_ABDOMEN", "service_name": "Ultrasound Abdomen", "category": "radiology", "description": "Standard abdominal sonography for general medical and obstetric workup."},
    {"id": _id(408), "facility_id": _id(105), "service_code": "CHEST_XRAY", "service_name": "Chest Radiography (Conventional)", "category": "radiology", "description": "Standard 300mA X-Ray unit for routine chest and skeletal views."},
    {"id": _id(409), "facility_id": _id(105), "service_code": "CBC", "service_name": "Complete Blood Count", "category": "laboratory", "description": "3-part differential automated blood cell counter."},
    {"id": _id(410), "facility_id": _id(105), "service_code": "ECG_12LEAD", "service_name": "12-Lead ECG", "category": "cardiology", "description": "Bedside 12-lead electrocardiograph for emergency and OPD evaluation."},

    # Community Health Centre Dhanora (_id(104))
    {"id": _id(411), "facility_id": _id(104), "service_code": "CHEST_XRAY", "service_name": "Routine Chest X-Ray", "category": "radiology", "description": "Basic mobile 100mA radiography unit."},
    {"id": _id(412), "facility_id": _id(104), "service_code": "CBC", "service_name": "Complete Blood Count", "category": "laboratory", "description": "Semi-automated cell counter and manual differential."},
    {"id": _id(413), "facility_id": _id(104), "service_code": "SPUTUM_AFB", "service_name": "Sputum Smear Microscopy", "category": "pathology", "description": "Ziehl-Neelsen staining and light microscopy for acid-fast bacilli."},

    # Rampur Primary Health Centre (_id(101))
    {"id": _id(414), "facility_id": _id(101), "service_code": "CBC", "service_name": "Basic Blood Profile & Hemoglobin", "category": "laboratory", "description": "Photometric hemoglobinometer and rapid diagnostic test kits."},
    {"id": _id(415), "facility_id": _id(101), "service_code": "URINE_ROUTINE", "service_name": "Urine Routine & Microscopic", "category": "laboratory", "description": "Dipstick test strips for protein, glucose, and sediment analysis."},

    # Sundarpur Sub-Centre (_id(102))
    {"id": _id(416), "facility_id": _id(102), "service_code": "POCT_SCREEN", "service_name": "Point-of-Care Rapid Screening", "category": "laboratory", "description": "Rapid blood glucose, pregnancy testing, and peripheral smear collection."},
]

DIAGNOSTIC_AVAILABILITY_DATA = [
    # District Hospital Lakhimpur
    {"id": _id(501), "facility_id": _id(103), "service_code": "USG_ABDOMEN", "operational_status": "operational", "reported_by": "Dr. V. Rao (Lead Radiologist, DH Lakhimpur)", "limitations_notes": "Both sonography suites operational. Priority slots available for acute abdomen and obstetric referrals."},
    {"id": _id(502), "facility_id": _id(103), "service_code": "CHEST_XRAY", "operational_status": "operational", "reported_by": "Rad-Tech S. Verma (DH Lakhimpur)", "limitations_notes": "Digital DR system operational 24/7. Walk-in queue typical wait ~30 mins."},
    {"id": _id(503), "facility_id": _id(103), "service_code": "ECG_12LEAD", "operational_status": "operational", "reported_by": "Staff Nurse K. Kumari (Cardiology OPD)", "limitations_notes": "ECG machine in Emergency Triaging active continuously."},
    {"id": _id(504), "facility_id": _id(103), "service_code": "CBC", "operational_status": "operational", "reported_by": "Lab Supervisor P. Das (DH Central Lab)", "limitations_notes": "Analyzer calibrated; reagent supply adequate for 500 tests."},
    {"id": _id(505), "facility_id": _id(103), "service_code": "RFP_KFT", "operational_status": "operational", "reported_by": "Biochemistry In-charge M. Roy", "limitations_notes": "Daily batches run at 11:00 AM and 03:00 PM; STAT available via emergency lab."},
    {"id": _id(506), "facility_id": _id(103), "service_code": "SPUTUM_AFB", "operational_status": "operational", "reported_by": "Microbiologist T. Sengupta", "limitations_notes": "Truenat cartridge stock adequate; turnaround time ~4 hours."},

    # Sub-District Hospital Kamalapur
    {"id": _id(507), "facility_id": _id(105), "service_code": "USG_ABDOMEN", "operational_status": "limited_capacity", "reported_by": "Dr. N. Joshi (Radiologist, SDH Kamalapur)", "limitations_notes": "Single visiting radiologist on duty Mon/Wed/Fri mornings only. Advance scheduling strongly advised."},
    {"id": _id(508), "facility_id": _id(105), "service_code": "CHEST_XRAY", "operational_status": "operational", "reported_by": "X-Ray Tech B. Kumar", "limitations_notes": "Operational 09:00 - 17:00."},
    {"id": _id(509), "facility_id": _id(105), "service_code": "CBC", "operational_status": "operational", "reported_by": "Lab Tech R. Sahu", "limitations_notes": "Routine CBC processing available on all weekdays."},
    {"id": _id(510), "facility_id": _id(105), "service_code": "ECG_12LEAD", "operational_status": "operational", "reported_by": "OPD In-charge Sister Mary", "limitations_notes": "Available in general OPD."},

    # CHC Dhanora
    {"id": _id(511), "facility_id": _id(104), "service_code": "CHEST_XRAY", "operational_status": "maintenance", "reported_by": "Medical Officer Dr. K. Anand", "limitations_notes": "Tube filament replacement pending service visit. Inbound cases recommended to redirect to DH Lakhimpur."},
    {"id": _id(512), "facility_id": _id(104), "service_code": "CBC", "operational_status": "operational", "reported_by": "Lab Assistant G. Prasad", "limitations_notes": "Semi-automated testing operational."},
    {"id": _id(513), "facility_id": _id(104), "service_code": "SPUTUM_AFB", "operational_status": "operational", "reported_by": "NTEP Senior Treatment Supervisor", "limitations_notes": "Designated Microscopy Centre (DMC) open weekdays 09:00 - 14:00."},

    # Rampur PHC
    {"id": _id(514), "facility_id": _id(101), "service_code": "CBC", "operational_status": "limited_capacity", "reported_by": "PHC MO Dr. R. K. Patel", "limitations_notes": "Hemoglobinometer operational; complete cell count requires referral to CHC Dhanora."},
    {"id": _id(515), "facility_id": _id(101), "service_code": "URINE_ROUTINE", "operational_status": "operational", "reported_by": "Staff Nurse Anita", "limitations_notes": "Reagent strips available."},

    # Sundarpur HSC
    {"id": _id(516), "facility_id": _id(102), "service_code": "POCT_SCREEN", "operational_status": "operational", "reported_by": "CHO Sunita", "limitations_notes": "Point-of-care rapid glucometer and malaria dipsticks available."},
]

SAMPLE_DIAGNOSTIC_REQUESTS = [
    {
        "id": _id(601),
        "referral_id": _id(201),
        "patient_id": _id(1),
        "facility_id": _id(103),
        "service_code": "USG_ABDOMEN",
        "service_name": "Ultrasound Abdomen & Pelvis",
        "category": "radiology",
        "clinical_indication": "Right upper quadrant tenderness; evaluate for cholelithiasis or biliary sludge.",
        "priority": "urgent",
        "status": "scheduled",
        "scheduled_date": "Tomorrow, 10:30 AM (Radiology Suite 2)",
        "notes": "Patient instructed to fast 6 hours prior to scan.",
        "requesting_actor": "Dr. R. K. Patel (Rampur PHC)",
        "client_event_id": _id(701),
    },
    {
        "id": _id(602),
        "referral_id": _id(204),
        "patient_id": _id(4),
        "facility_id": _id(103),
        "service_code": "CHEST_XRAY",
        "service_name": "Digital Chest Radiography",
        "category": "radiology",
        "clinical_indication": "Chronic productive cough > 3 weeks, hemoptysis, and evening pyrexia.",
        "priority": "urgent",
        "status": "completed",
        "scheduled_date": "Today, 11:00 AM",
        "requesting_actor": "CHC Dhanora Medical Team",
        "performing_technician_or_lab": "Rad-Tech S. Verma (Radiology Dept, DH Lakhimpur)",
        "result_summary": "Patchy alveolar consolidation in right upper lobe apical segment. Clear costophrenic angles. Normal cardiothoracic ratio.",
        "document_reference_id": "SYN-DOC-RAD-8821",
        "client_event_id": _id(702),
    },
]


def seed_diagnostics_if_empty(db):
    """Seed diagnostic capabilities, availability reports, and sample requests if empty."""
    if db.query(DiagnosticCapability).first() is not None:
        return False

    now = _utcnow()

    # 1. Capabilities
    for c in DIAGNOSTIC_CAPABILITY_DATA:
        db.add(DiagnosticCapability(**c, created_at=now, synthetic="true"))

    # 2. Availability Reports
    for a in DIAGNOSTIC_AVAILABILITY_DATA:
        db.add(DiagnosticAvailabilityReport(**a, reported_at=now, synthetic="true"))

    db.flush()

    # 3. Sample Diagnostic Requests
    for r in SAMPLE_DIAGNOSTIC_REQUESTS:
        completed_at = now if r["status"] == "completed" else None
        db.add(
            DiagnosticRequest(
                id=r["id"],
                referral_id=r["referral_id"],
                patient_id=r["patient_id"],
                facility_id=r["facility_id"],
                service_code=r["service_code"],
                service_name=r["service_name"],
                category=r["category"],
                clinical_indication=r["clinical_indication"],
                priority=r["priority"],
                status=r["status"],
                scheduled_date=r.get("scheduled_date"),
                notes=r.get("notes"),
                requesting_actor=r.get("requesting_actor", "Frontline Team"),
                performing_technician_or_lab=r.get("performing_technician_or_lab"),
                completed_at=completed_at,
                result_summary=r.get("result_summary"),
                document_reference_id=r.get("document_reference_id"),
                client_event_id=r.get("client_event_id"),
                synthetic="true",
                created_at=now,
                updated_at=now,
            )
        )

    db.commit()
    return True


# ---------------------------------------------------------------------------
# Stage 8: Follow-up & Care Coordination Seed Tasks
# ---------------------------------------------------------------------------
def seed_tasks_if_empty(db: Session) -> bool:
    """Seed sample follow-up coordination tasks if empty."""
    if db.query(FollowUpTask).first() is not None:
        return False

    referrals = db.query(Referral).order_by(Referral.created_at.asc()).all()
    if not referrals:
        return False

    sample_definitions = [
        {
            "title": "Confirm fasting preparation & travel support for ultrasound",
            "description": "Counsel patient to fast 6 hours prior to morning ultrasound appointment. Verify ASHA travel escort.",
            "task_type": "diagnostic_coordination",
            "priority": "routine",
            "status": "in_progress",
            "assigned_actor_role": "anm_nurse",
            "assigned_actor_name": "Sister Teresa (ANM)",
            "due_date": "2026-11-29",
        },
        {
            "title": "Home BP log check & medication compliance review",
            "description": "Visit patient home to record sitting BP. Check compliance with prescribed medication and dietary salt restriction.",
            "task_type": "patient_followup",
            "priority": "urgent",
            "status": "open",
            "assigned_actor_role": "asha_worker",
            "assigned_actor_name": "Sunita Devi (ASHA)",
            "due_date": "2026-11-25",  # Overdue for UI indicator demo
        },
        {
            "title": "Clarify clinical history & previous investigation records",
            "description": "Collect previous treatment card from community sub-centre to clarify history and submit to consultant.",
            "task_type": "clarification",
            "priority": "urgent",
            "status": "open",
            "assigned_actor_role": "medical_officer",
            "assigned_actor_name": "Dr. K. Verma (MO Rampur PHC)",
            "due_date": "2026-11-28",
        },
        {
            "title": "Deliver morning sputum specimen bottles to CHC laboratory",
            "description": "Collect spot sputum sample containers from patient residence and transport to CHC lab cold box.",
            "task_type": "diagnostic_coordination",
            "priority": "routine",
            "status": "completed",
            "assigned_actor_role": "asha_worker",
            "assigned_actor_name": "Geeta Bai (ASHA)",
            "completed_by": "Geeta Bai (ASHA)",
            "completion_notes": "Specimens successfully delivered to CHC Lab technician P. Das. Receipt recorded.",
        },
        {
            "title": "Coordinate specialized referral transport to District Hospital",
            "description": "Arrange ambulance or local transport voucher for parent and patient to travel on OPD day.",
            "task_type": "referral_coordination",
            "priority": "emergency",
            "status": "in_progress",
            "assigned_actor_role": "chc_coordinator",
            "assigned_actor_name": "R. Sharma (CHC Referral Coordinator)",
            "due_date": "2026-11-28",
        },
    ]

    now = _utcnow()
    for i, t in enumerate(sample_definitions):
        ref = referrals[i % len(referrals)]
        completed_at = now if t["status"] == "completed" else None
        db.add(
            FollowUpTask(
                id=str(uuid.uuid4()),
                referral_id=ref.id,
                patient_id=ref.patient_id,
                title=t["title"],
                description=t["description"],
                task_type=t["task_type"],
                priority=t["priority"],
                status=t["status"],
                assigned_actor_role=t["assigned_actor_role"],
                assigned_actor_name=t["assigned_actor_name"],
                due_date=t.get("due_date"),
                completion_notes=t.get("completion_notes"),
                completed_at=completed_at,
                completed_by=t.get("completed_by"),
                client_event_id=str(uuid.uuid4()),
                synthetic="true",
                created_at=now,
                updated_at=now,
            )
        )

    db.commit()
    return True


