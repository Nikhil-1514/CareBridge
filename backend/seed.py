"""Synthetic regional seed data – Andhra Pradesh & Telangana reference network.

DISCLAIMER & INTEGRITY NOTICE:
- All patient names, demographics, phone numbers, and clinical narratives are 100% synthetic and fictional.
- Real healthcare facility names from Andhra Pradesh and Telangana are used strictly as public reference
  facilities for geographic realism and public health routing hierarchy (PHC -> CHC -> SDH -> DH/Teaching).
- CareBridge does NOT claim these facilities are connected, participating in this platform, or providing live services.
- No real Protected Health Information (PHI) or personally identifiable information is used or stored.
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


# ---------------------------------------------------------------------------
# 1. Synthetic Patients (Andhra Pradesh & Telangana)
# ---------------------------------------------------------------------------
PATIENT_DATA = [
    {
        "id": _id(1),
        "synthetic_id": "SYN-PAT-0001",
        "name": "Lakshmi Prasanna K.",
        "age": 34,
        "sex": "F",
        "phone": "+91-91234-50001",
        "village": "Anandapuram Mandal, Visakhapatnam District (AP)",
        "clinical_notes": "Recurrent right upper quadrant abdominal pain; needs ultrasound evaluation at King George Hospital (KGH) to rule out cholelithiasis.",
    },
    {
        "id": _id(2),
        "synthetic_id": "SYN-PAT-0002",
        "name": "Venkateswara Rao M.",
        "age": 52,
        "sex": "M",
        "phone": "+91-91234-50002",
        "village": "Hasanparthy, Hanumakonda District (Telangana)",
        "clinical_notes": "Uncontrolled essential hypertension (160/100 mmHg) despite dual therapy; specialist medication review requested.",
    },
    {
        "id": _id(3),
        "synthetic_id": "SYN-PAT-0003",
        "name": "Swapna Rani B.",
        "age": 28,
        "sex": "F",
        "phone": "+91-91234-50003",
        "village": "Bheemunipatnam (Bheemili), Visakhapatnam District (AP)",
        "clinical_notes": "High-risk pregnancy (28 weeks, prior lower-segment C-section, borderline gestational hypertension); requires specialist antenatal supervision.",
    },
    {
        "id": _id(4),
        "synthetic_id": "SYN-PAT-0004",
        "name": "Srinivasulu Reddy K.",
        "age": 65,
        "sex": "M",
        "phone": "+91-91234-50004",
        "village": "Wardhannapet, Warangal District (Telangana)",
        "clinical_notes": "Chronic productive cough > 3 weeks, evening fever, weight loss; referral for sputum smear and digital chest X-ray screening.",
    },
    {
        "id": _id(5),
        "synthetic_id": "SYN-PAT-0005",
        "name": "Kavitha Devi P.",
        "age": 8,
        "sex": "F",
        "phone": "+91-91234-50005",
        "village": "Narsipatnam, Anakapalli District (AP)",
        "clinical_notes": "Recurrent episodes of fatigue, pallor, mild splenomegaly; paediatric referral for complete blood count and haemoglobin electrophoresis.",
    },
    {
        "id": _id(6),
        "synthetic_id": "SYN-PAT-0006",
        "name": "Syed Nizamuddin",
        "age": 45,
        "sex": "M",
        "phone": "+91-91234-50006",
        "village": "Charminar Mandal, Hyderabad District (Telangana)",
        "clinical_notes": "Type 2 diabetes mellitus with non-healing plantar ulcer right foot (Grade 2 Wagner); requires surgical debridement and glycemic stabilization.",
    },
    {
        "id": _id(7),
        "synthetic_id": "SYN-PAT-0007",
        "name": "Subbamma Y.",
        "age": 70,
        "sex": "F",
        "phone": "+91-91234-50007",
        "village": "Tenali Mandal, Guntur District (AP)",
        "clinical_notes": "Progressive painless diminution of vision in both eyes (R > L); evaluation for senile cataract surgery.",
    },
    {
        "id": _id(8),
        "synthetic_id": "SYN-PAT-0008",
        "name": "Chandra Shekar G.",
        "age": 40,
        "sex": "M",
        "phone": "+91-91234-50008",
        "village": "Inavolu Mandal, Hanumakonda District (Telangana)",
        "clinical_notes": "Exertional retrosternal chest heaviness radiating to left shoulder; urgent ECG and cardiologist evaluation required at tertiary centre.",
    },
    {
        "id": _id(9),
        "synthetic_id": "SYN-PAT-0009",
        "name": "Padmavati Ch.",
        "age": 22,
        "sex": "F",
        "phone": "+91-91234-50009",
        "village": "Chandragiri, Tirupati District (AP)",
        "clinical_notes": "Severe microcytic hypochromic anaemia (Hb 6.8 g/dL) with lethargy and exertional dyspnea; IV iron sucrose or transfusion workup required.",
    },
    {
        "id": _id(10),
        "synthetic_id": "SYN-PAT-0010",
        "name": "Mallesham T.",
        "age": 55,
        "sex": "M",
        "phone": "+91-91234-50010",
        "village": "Manakondur Mandal, Karimnagar District (Telangana)",
        "clinical_notes": "Bilateral knee joint pain, morning stiffness > 45 mins, joint effusion; referral to rheumatology / orthopaedics.",
    },
]

# ---------------------------------------------------------------------------
# 2. Regional Healthcare Facilities (Andhra Pradesh & Telangana)
# ---------------------------------------------------------------------------
FACILITY_DATA = [
    {
        "id": _id(101),
        "name": "Primary Health Centre Anandapuram",
        "facility_type": "PHC",
        "district": "Visakhapatnam",
        "contact": "+91-891-2856011",
        "capabilities": "Outpatient clinic, basic immunisation, normal delivery, routine blood & urine tests, NCD screening, frontline referral triage.",
    },
    {
        "id": _id(102),
        "name": "Ayushman Arogya Mandir Sub-Centre Hasanparthy",
        "facility_type": "HSC",
        "district": "Hanumakonda",
        "contact": "+91-870-2458022",
        "capabilities": "First-aid, NCD hypertension & diabetes screening, maternal health outreach, point-of-care rapid testing, community referral initiation.",
    },
    {
        "id": _id(103),
        "name": "King George Hospital (KGH)",
        "facility_type": "DH",
        "district": "Visakhapatnam",
        "contact": "+91-891-2564891",
        "capabilities": "1500-bed apex government teaching & tertiary referral hospital affiliated with Andhra Medical College; multi-specialty surgery, high-risk obstetrics, cardiology, nephrology, intensive care units (ICU), 24x7 emergency & trauma centre.",
    },
    {
        "id": _id(104),
        "name": "Community Health Centre Bheemunipatnam",
        "facility_type": "CHC",
        "district": "Visakhapatnam",
        "contact": "+91-8933-224411",
        "capabilities": "50-bed secondary inpatient care, 24-hour emergency obstetrics & delivery, digital radiography, semi-automated biochemistry & pathology lab, NCD stabilization.",
    },
    {
        "id": _id(105),
        "name": "Area Hospital Narsipatnam",
        "facility_type": "SDH",
        "district": "Anakapalli",
        "contact": "+91-8932-232100",
        "capabilities": "100-bed sub-district secondary care hospital, general medicine, obstetrics & gynaecology, paediatrics, ultrasonography, digital X-ray, trauma stabilisation.",
    },
    {
        "id": _id(106),
        "name": "Mahatma Gandhi Memorial (MGM) Hospital",
        "facility_type": "DH",
        "district": "Warangal",
        "contact": "+91-870-2441100",
        "capabilities": "1200-bed apex government tertiary teaching hospital affiliated with Kakatiya Medical College; general medicine, cardiology, neurology, pediatrics, emergency & critical care.",
    },
    {
        "id": _id(107),
        "name": "Community Health Centre Wardhannapet",
        "facility_type": "CHC",
        "district": "Warangal",
        "contact": "+91-8711-236500",
        "capabilities": "30-bed secondary care, emergency obstetrics, neonatal stabilization, basic microscopy & biochemistry lab, routine radiography.",
    },
    {
        "id": _id(108),
        "name": "District Hospital Karimnagar",
        "facility_type": "DH",
        "district": "Karimnagar",
        "contact": "+91-878-2243100",
        "capabilities": "350-bed secondary referral hospital, general surgery, dialysis centre, blood bank, digital radiography, 24x7 emergency & trauma care.",
    },
    {
        "id": _id(109),
        "name": "Government General Hospital (GGH) Guntur",
        "facility_type": "DH",
        "district": "Guntur",
        "contact": "+91-863-2224001",
        "capabilities": "Government tertiary teaching hospital affiliated with Guntur Medical College; comprehensive multi-specialty surgery, oncology, cardiology, burn ICU, trauma care.",
    },
    {
        "id": _id(110),
        "name": "SVRR Government General Hospital (Ruia Hospital)",
        "facility_type": "DH",
        "district": "Tirupati",
        "contact": "+91-877-2287777",
        "capabilities": "Apex tertiary healthcare and teaching hospital in Rayalaseema region affiliated with SV Medical College; 1000+ beds, advanced diagnostics, super-specialty surgical units.",
    },
]

# ---------------------------------------------------------------------------
# 3. Seeded Referral Journeys
# ---------------------------------------------------------------------------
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

# ---------------------------------------------------------------------------
# 4. Seeded Events (Append-Only Audit Trail)
# ---------------------------------------------------------------------------
EVENT_DATA = [
    {
        "referral_id": _id(201),
        "event_id": _id(301),
        "event_type": "ReferralCreated",
        "description": "Referral initiated by Medical Officer at Primary Health Centre Anandapuram for ultrasound evaluation at King George Hospital (KGH).",
        "server_sequence": 1,
    },
    {
        "referral_id": _id(202),
        "event_id": _id(302),
        "event_type": "ReferralCreated",
        "description": "Referral drafted for high-risk pregnancy ANC specialist consult at Area Hospital Narsipatnam.",
        "server_sequence": 2,
    },
    {
        "referral_id": _id(203),
        "event_id": _id(303),
        "event_type": "ReferralCreated",
        "description": "Referral created at CHC Bheemunipatnam for suspected pulmonary TB workup.",
        "server_sequence": 3,
    },
    {
        "referral_id": _id(203),
        "event_id": _id(304),
        "event_type": "FacilityAcked",
        "description": "King George Hospital (KGH) desk acknowledged referral and verified arrival window.",
        "server_sequence": 4,
    },
    {
        "referral_id": _id(204),
        "event_id": _id(305),
        "event_type": "ReferralCreated",
        "description": "Emergency referral for acute cardiac workup initiated from Hasanparthy Sub-Centre.",
        "server_sequence": 5,
    },
    {
        "referral_id": _id(204),
        "event_id": _id(306),
        "event_type": "FacilityAcked",
        "description": "King George Hospital (KGH) Emergency desk acknowledged patient inbound.",
        "server_sequence": 6,
    },
]

# ---------------------------------------------------------------------------
# 5. Diagnostic Capabilities & Availability
# ---------------------------------------------------------------------------
DIAGNOSTIC_CAPABILITY_DATA = [
    # King George Hospital (KGH) Visakhapatnam (_id(103))
    {"id": _id(401), "facility_id": _id(103), "service_code": "USG_ABDOMEN", "service_name": "Ultrasound Abdomen & Pelvis", "category": "radiology", "description": "High-resolution abdominal & pelvic sonography for hepatobiliary, renal, and obstetric evaluation."},
    {"id": _id(402), "facility_id": _id(103), "service_code": "CHEST_XRAY", "service_name": "Digital Chest Radiography", "category": "radiology", "description": "Digital PA view chest radiography for pulmonary and cardiac screening."},
    {"id": _id(403), "facility_id": _id(103), "service_code": "ECG_12LEAD", "service_name": "12-Lead Electrocardiogram", "category": "cardiology", "description": "Standard resting 12-lead ECG with rhythm strip."},
    {"id": _id(404), "facility_id": _id(103), "service_code": "CBC", "service_name": "Complete Blood Count", "category": "laboratory", "description": "Automated 5-part hematology analyzer (Hb, TLC, DLC, Platelet count, RBC indices)."},
    {"id": _id(405), "facility_id": _id(103), "service_code": "RFP_KFT", "service_name": "Renal Function Panel", "category": "laboratory", "description": "Serum Creatinine, Urea, Uric acid, and Electrolytes (Na+, K+)."},
    {"id": _id(406), "facility_id": _id(103), "service_code": "SPUTUM_AFB", "service_name": "Sputum AFB Smear & Truenat", "category": "pathology", "description": "Direct smear microscopy and molecular Truenat testing for TB screening."},

    # Area Hospital Narsipatnam (_id(105))
    {"id": _id(407), "facility_id": _id(105), "service_code": "USG_ABDOMEN", "service_name": "Ultrasound Abdomen", "category": "radiology", "description": "Standard abdominal sonography for general medical and obstetric workup."},
    {"id": _id(408), "facility_id": _id(105), "service_code": "CHEST_XRAY", "service_name": "Chest Radiography (Conventional)", "category": "radiology", "description": "Standard 300mA X-Ray unit for routine chest and skeletal views."},
    {"id": _id(409), "facility_id": _id(105), "service_code": "CBC", "service_name": "Complete Blood Count", "category": "laboratory", "description": "3-part differential automated blood cell counter."},
    {"id": _id(410), "facility_id": _id(105), "service_code": "ECG_12LEAD", "service_name": "12-Lead ECG", "category": "cardiology", "description": "Bedside 12-lead electrocardiograph for emergency and OPD evaluation."},

    # Community Health Centre Bheemunipatnam (_id(104))
    {"id": _id(411), "facility_id": _id(104), "service_code": "CHEST_XRAY", "service_name": "Routine Chest X-Ray", "category": "radiology", "description": "Basic mobile 100mA radiography unit."},
    {"id": _id(412), "facility_id": _id(104), "service_code": "CBC", "service_name": "Complete Blood Count", "category": "laboratory", "description": "Semi-automated cell counter and manual differential."},
    {"id": _id(413), "facility_id": _id(104), "service_code": "SPUTUM_AFB", "service_name": "Sputum Smear Microscopy", "category": "pathology", "description": "Ziehl-Neelsen staining and light microscopy for acid-fast bacilli."},

    # Primary Health Centre Anandapuram (_id(101))
    {"id": _id(414), "facility_id": _id(101), "service_code": "CBC", "service_name": "Basic Blood Profile & Hemoglobin", "category": "laboratory", "description": "Photometric hemoglobinometer and rapid diagnostic test kits."},
    {"id": _id(415), "facility_id": _id(101), "service_code": "URINE_ROUTINE", "service_name": "Urine Routine & Microscopic", "category": "laboratory", "description": "Dipstick test strips for protein, glucose, and sediment analysis."},

    # Ayushman Arogya Mandir Sub-Centre Hasanparthy (_id(102))
    {"id": _id(416), "facility_id": _id(102), "service_code": "POCT_SCREEN", "service_name": "Point-of-Care Rapid Screening", "category": "laboratory", "description": "Rapid blood glucose, pregnancy testing, and peripheral smear collection."},

    # MGM Hospital Warangal (_id(106))
    {"id": _id(417), "facility_id": _id(106), "service_code": "CHEST_XRAY", "service_name": "Digital Chest Radiography", "category": "radiology", "description": "High-throughput digital radiography suite."},
    {"id": _id(418), "facility_id": _id(106), "service_code": "ECG_12LEAD", "service_name": "12-Lead Electrocardiogram", "category": "cardiology", "description": "Emergency and cardiology OPD ECG telemetry."},

    # District Hospital Karimnagar (_id(108))
    {"id": _id(419), "facility_id": _id(108), "service_code": "CBC", "service_name": "Complete Blood Count", "category": "laboratory", "description": "Automated hematology analyzer."},
]

DIAGNOSTIC_AVAILABILITY_DATA = [
    # King George Hospital (KGH) Visakhapatnam
    {"id": _id(501), "facility_id": _id(103), "service_code": "USG_ABDOMEN", "operational_status": "operational", "reported_by": "Dr. V. Ramana (Lead Radiologist, KGH Visakhapatnam)", "limitations_notes": "Both sonography suites operational. Priority slots available for acute abdomen and obstetric referrals."},
    {"id": _id(502), "facility_id": _id(103), "service_code": "CHEST_XRAY", "operational_status": "operational", "reported_by": "Rad-Tech K. Satyanarayana (KGH Visakhapatnam)", "limitations_notes": "Digital DR system operational 24/7. Walk-in queue typical wait ~25 mins."},
    {"id": _id(503), "facility_id": _id(103), "service_code": "ECG_12LEAD", "operational_status": "operational", "reported_by": "Staff Nurse K. Kumari (Cardiology OPD, KGH)", "limitations_notes": "ECG machine in Emergency Triaging active continuously."},
    {"id": _id(504), "facility_id": _id(103), "service_code": "CBC", "operational_status": "operational", "reported_by": "Lab Supervisor P. Nageswara Rao (KGH Central Lab)", "limitations_notes": "Analyzer calibrated; reagent supply adequate for 600 tests."},
    {"id": _id(505), "facility_id": _id(103), "service_code": "RFP_KFT", "operational_status": "operational", "reported_by": "Biochemistry In-charge Dr. M. Roy (KGH)", "limitations_notes": "Daily batches run at 11:00 AM and 03:00 PM; STAT available via emergency lab."},
    {"id": _id(506), "facility_id": _id(103), "service_code": "SPUTUM_AFB", "operational_status": "operational", "reported_by": "Microbiologist Dr. T. Sengupta (KGH)", "limitations_notes": "Truenat cartridge stock adequate; turnaround time ~4 hours."},

    # Area Hospital Narsipatnam
    {"id": _id(507), "facility_id": _id(105), "service_code": "USG_ABDOMEN", "operational_status": "limited_capacity", "reported_by": "Dr. N. Murthy (Radiologist, Area Hospital Narsipatnam)", "limitations_notes": "Single visiting radiologist on duty Mon/Wed/Fri mornings only. Advance scheduling strongly advised."},
    {"id": _id(508), "facility_id": _id(105), "service_code": "CHEST_XRAY", "operational_status": "operational", "reported_by": "X-Ray Tech B. Appala Naidu", "limitations_notes": "Operational 09:00 - 17:00."},
    {"id": _id(509), "facility_id": _id(105), "service_code": "CBC", "operational_status": "operational", "reported_by": "Lab Tech R. Sahu", "limitations_notes": "Routine CBC processing available on all weekdays."},
    {"id": _id(510), "facility_id": _id(105), "service_code": "ECG_12LEAD", "operational_status": "operational", "reported_by": "OPD In-charge Sister Lakshmi", "limitations_notes": "Available in general OPD."},

    # CHC Bheemunipatnam
    {"id": _id(511), "facility_id": _id(104), "service_code": "CHEST_XRAY", "operational_status": "maintenance", "reported_by": "Medical Officer Dr. K. Venkat (CHC Bheemunipatnam)", "limitations_notes": "Tube filament replacement pending service visit. Inbound cases recommended to redirect to King George Hospital (KGH)."},
    {"id": _id(512), "facility_id": _id(104), "service_code": "CBC", "operational_status": "operational", "reported_by": "Lab Assistant G. Prasad", "limitations_notes": "Semi-automated testing operational."},
    {"id": _id(513), "facility_id": _id(104), "service_code": "SPUTUM_AFB", "operational_status": "operational", "reported_by": "NTEP Senior Treatment Supervisor (Bheemili DMC)", "limitations_notes": "Designated Microscopy Centre (DMC) open weekdays 09:00 - 14:00."},

    # Primary Health Centre Anandapuram
    {"id": _id(514), "facility_id": _id(101), "service_code": "CBC", "operational_status": "limited_capacity", "reported_by": "PHC MO Dr. R. Sudhakar (PHC Anandapuram)", "limitations_notes": "Hemoglobinometer operational; complete cell count requires referral to CHC Bheemunipatnam or KGH."},
    {"id": _id(515), "facility_id": _id(101), "service_code": "URINE_ROUTINE", "operational_status": "operational", "reported_by": "Staff Nurse Anita", "limitations_notes": "Reagent strips available."},

    # Hasanparthy Sub-Centre
    {"id": _id(516), "facility_id": _id(102), "service_code": "POCT_SCREEN", "operational_status": "operational", "reported_by": "CHO K. Sujatha (HWC Hasanparthy)", "limitations_notes": "Point-of-care rapid glucometer and malaria dipsticks available."},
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
        "scheduled_date": "Tomorrow, 10:30 AM (Radiology Suite 2, KGH)",
        "notes": "Patient instructed to fast 6 hours prior to scan.",
        "requesting_actor": "Dr. R. Sudhakar (PHC Anandapuram)",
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
        "requesting_actor": "CHC Bheemunipatnam Medical Team",
        "performing_technician_or_lab": "Rad-Tech K. Satyanarayana (Radiology Dept, KGH Visakhapatnam)",
        "result_summary": "Patchy alveolar consolidation in right upper lobe apical segment. Clear costophrenic angles. Normal cardiothoracic ratio.",
        "document_reference_id": "SYN-DOC-RAD-8821",
        "client_event_id": _id(702),
    },
]


def seed_if_empty(db: Session) -> bool:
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


def seed_diagnostics_if_empty(db: Session) -> bool:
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


def seed_tasks_if_empty(db: Session) -> bool:
    """Seed sample follow-up coordination tasks if empty."""
    if db.query(FollowUpTask).first() is not None:
        return False

    referrals = db.query(Referral).order_by(Referral.created_at.asc()).all()
    if not referrals:
        return False

    sample_definitions = [
        {
            "title": "Confirm fasting preparation & travel support for ultrasound at KGH",
            "description": "Counsel patient to fast 6 hours prior to morning ultrasound appointment. Verify ASHA travel escort.",
            "task_type": "diagnostic_coordination",
            "priority": "routine",
            "status": "in_progress",
            "assigned_actor_role": "anm_nurse",
            "assigned_actor_name": "Sister Teresa (ANM)",
            "due_date": "2026-11-29",
        },
        {
            "title": "Home BP log check & medication compliance review in Hasanparthy",
            "description": "Visit patient home to record sitting BP. Check compliance with prescribed medication and dietary salt restriction.",
            "task_type": "patient_followup",
            "priority": "urgent",
            "status": "open",
            "assigned_actor_role": "asha_worker",
            "assigned_actor_name": "Sunita Devi (ASHA)",
            "due_date": "2026-11-25",  # Overdue for UI indicator demo
        },
        {
            "title": "Clarify clinical history & previous investigation records from Anandapuram PHC",
            "description": "Collect previous treatment card from community sub-centre to clarify history and submit to consultant.",
            "task_type": "clarification",
            "priority": "urgent",
            "status": "open",
            "assigned_actor_role": "medical_officer",
            "assigned_actor_name": "Dr. R. Sudhakar (MO Anandapuram PHC)",
            "due_date": "2026-11-28",
        },
        {
            "title": "Deliver morning sputum specimen bottles to CHC Bheemunipatnam laboratory",
            "description": "Collect spot sputum sample containers from patient residence and transport to CHC lab cold box.",
            "task_type": "diagnostic_coordination",
            "priority": "routine",
            "status": "completed",
            "assigned_actor_role": "asha_worker",
            "assigned_actor_name": "Geeta Bai (ASHA)",
            "completed_by": "Geeta Bai (ASHA)",
            "completion_notes": "Specimens successfully delivered to CHC Lab technician G. Prasad. Receipt recorded.",
        },
        {
            "title": "Coordinate specialized referral transport to King George Hospital (KGH)",
            "description": "Arrange 108 ambulance or local transport voucher for parent and patient to travel on OPD day.",
            "task_type": "referral_coordination",
            "priority": "emergency",
            "status": "in_progress",
            "assigned_actor_role": "chc_coordinator",
            "assigned_actor_name": "R. Prasad (CHC Referral Coordinator)",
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


# ---------------------------------------------------------------------------
# 6. Idempotent Regional Data Migration Engine
# ---------------------------------------------------------------------------
def migrate_regional_seed_data(db: Session) -> dict:
    """Safely and idempotently update existing seed records in-place.
    
    This migration strategy:
    1. Preserves existing entity IDs (primary keys and foreign keys) so all user-created
       referrals, events, and specialist notes remain 100% valid and unbroken.
    2. Updates facility names, districts, contacts, and capabilities to the AP/Telangana network.
    3. Adds any newly introduced regional facilities (e.g. MGM Hospital, DH Karimnagar).
    4. Updates synthetic patient records in-place to regionally grounded demographics.
    5. Updates diagnostic capabilities and provenance reports.
    6. Updates seeded referral descriptions and event summaries that reference old facility names.
    7. Avoids creating duplicate records when executed repeatedly.
    """
    stats = {
        "facilities_updated": 0,
        "facilities_added": 0,
        "patients_updated": 0,
        "patients_added": 0,
        "capabilities_upserted": 0,
        "availability_upserted": 0,
        "diagnostic_requests_updated": 0,
        "referrals_updated": 0,
        "events_updated": 0,
    }

    now = _utcnow()

    # 1. Migrate Facilities
    for f_data in FACILITY_DATA:
        fac = db.query(Facility).filter_by(id=f_data["id"]).first()
        if fac:
            fac.name = f_data["name"]
            fac.facility_type = f_data["facility_type"]
            fac.district = f_data["district"]
            fac.contact = f_data["contact"]
            fac.capabilities = f_data["capabilities"]
            fac.synthetic = "true"
            stats["facilities_updated"] += 1
        else:
            db.add(Facility(**f_data, synthetic="true"))
            stats["facilities_added"] += 1

    db.flush()

    # 2. Migrate Patients
    for p_data in PATIENT_DATA:
        pat = db.query(Patient).filter_by(id=p_data["id"]).first()
        if pat:
            pat.synthetic_id = p_data["synthetic_id"]
            pat.name = p_data["name"]
            pat.age = p_data["age"]
            pat.sex = p_data["sex"]
            pat.phone = p_data["phone"]
            pat.village = p_data["village"]
            pat.clinical_notes = p_data["clinical_notes"]
            pat.synthetic = "true"
            stats["patients_updated"] += 1
        else:
            db.add(Patient(**p_data, created_at=now, synthetic="true"))
            stats["patients_added"] += 1

    db.flush()

    # 3. Migrate Diagnostic Capabilities
    for c_data in DIAGNOSTIC_CAPABILITY_DATA:
        cap = db.query(DiagnosticCapability).filter_by(id=c_data["id"]).first()
        if cap:
            cap.facility_id = c_data["facility_id"]
            cap.service_code = c_data["service_code"]
            cap.service_name = c_data["service_name"]
            cap.category = c_data["category"]
            cap.description = c_data["description"]
            cap.synthetic = "true"
        else:
            db.add(DiagnosticCapability(**c_data, created_at=now, synthetic="true"))
        stats["capabilities_upserted"] += 1

    db.flush()

    # 4. Migrate Diagnostic Availability Reports
    for a_data in DIAGNOSTIC_AVAILABILITY_DATA:
        rep = db.query(DiagnosticAvailabilityReport).filter_by(id=a_data["id"]).first()
        if rep:
            rep.facility_id = a_data["facility_id"]
            rep.service_code = a_data["service_code"]
            rep.operational_status = a_data["operational_status"]
            rep.reported_by = a_data["reported_by"]
            rep.limitations_notes = a_data["limitations_notes"]
            rep.synthetic = "true"
        else:
            db.add(DiagnosticAvailabilityReport(**a_data, reported_at=now, synthetic="true"))
        stats["availability_upserted"] += 1

    db.flush()

    # 5. Migrate Sample Diagnostic Requests
    for r_data in SAMPLE_DIAGNOSTIC_REQUESTS:
        req = db.query(DiagnosticRequest).filter_by(id=r_data["id"]).first()
        if req:
            req.service_name = r_data["service_name"]
            req.clinical_indication = r_data["clinical_indication"]
            req.scheduled_date = r_data.get("scheduled_date")
            req.notes = r_data.get("notes")
            req.requesting_actor = r_data.get("requesting_actor", req.requesting_actor)
            req.performing_technician_or_lab = r_data.get("performing_technician_or_lab", req.performing_technician_or_lab)
            if "result_summary" in r_data:
                req.result_summary = r_data["result_summary"]
            stats["diagnostic_requests_updated"] += 1

    db.flush()

    # 6. Update seed referral notes & event descriptions referencing old facilities
    for r_data in REFERRAL_DATA:
        ref = db.query(Referral).filter_by(id=r_data["id"]).first()
        if ref:
            ref.reason = r_data["reason"]
            stats["referrals_updated"] += 1

    for e_data in EVENT_DATA:
        ev = db.query(ReferralEvent).filter_by(event_id=e_data["event_id"]).first()
        if ev:
            ev.description = e_data["description"]
            stats["events_updated"] += 1

    # 7. Update initial follow-up tasks if they contain old names
    tasks = db.query(FollowUpTask).all()
    name_replacements = [
        ("MO Rampur PHC", "MO Anandapuram PHC"),
        ("Rampur PHC", "Anandapuram PHC"),
        ("DH Lakhimpur", "King George Hospital (KGH)"),
        ("District Hospital", "King George Hospital (KGH)"),
        ("CHC Dhanora", "CHC Bheemunipatnam"),
        ("Sundarpur", "Hasanparthy"),
    ]
    for t in tasks:
        modified = False
        for old_s, new_s in name_replacements:
            if t.title and old_s in t.title:
                t.title = t.title.replace(old_s, new_s)
                modified = True
            if t.description and old_s in t.description:
                t.description = t.description.replace(old_s, new_s)
                modified = True
            if t.assigned_actor_name and old_s in t.assigned_actor_name:
                t.assigned_actor_name = t.assigned_actor_name.replace(old_s, new_s)
                modified = True
            if t.completed_by and old_s in t.completed_by:
                t.completed_by = t.completed_by.replace(old_s, new_s)
                modified = True
            if t.completion_notes and old_s in t.completion_notes:
                t.completion_notes = t.completion_notes.replace(old_s, new_s)
                modified = True

    db.commit()
    return stats


if __name__ == "__main__":
    from database import engine, Base
    print("CareBridge: Initializing tables and running regional dataset migration...")
    Base.metadata.create_all(bind=engine)
    session = Session(engine)
    try:
        seeded_fresh = seed_if_empty(session)
        seed_diagnostics_if_empty(session)
        seed_tasks_if_empty(session)
        res = migrate_regional_seed_data(session)
        print(f"Migration Result: {res} (Fresh Seed: {seeded_fresh})")
    finally:
        session.close()
