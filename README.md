# CareBridge — Rural Healthcare Referral & Care Coordination Platform

CareBridge is a local-first healthcare coordination platform designed for rural and low-resource health settings. It coordinates frontline community health workers, primary health centres (PHCs), community health centres (CHCs), and district hospitals under intermittent connectivity boundaries.

---

## Key Highlights

- **Local-First & Offline Resilience**: Frontline workers can draft and create referrals offline using IndexedDB and Dexie.js. Upon reconnection, an idempotent batch sync engine transmits records without duplication.
- **Append-Only Immutable Audit Trail**: Every operational event (`ReferralCreated`, `FacilityAcked`, `PatientAttended`, `OperationalDisposition`, `SpecialistFeedback`, `DiagnosticScheduled`, `DiagnosticResult`, `FollowUpTask`, `TaskCompleted`) is persisted in an audit log with monotonically ordered sequence numbers.
- **Receiving Facility Operations**: Clearly distinguishes between acknowledgment, actual patient attendance, and operational dispositions (`assessed`, `redirected`, `did_not_attend`, `unable_to_process`).
- **Specialist Consultation & Triage**: Specialist queue sorted by clinician priority (emergency, urgent, routine), supporting guidance, clarification requests, and in-person referral recommendations.
- **Diagnostic Coordination**: Facilities publish diagnostic capabilities and time-qualified availability reports with provenance. Requisitions progress through requested, scheduled, and completed states with observational result metadata.
- **Frontline Follow-Up Tasks**: Generates operational tasks for ASHA workers, ANMs, and coordinators with due dates, priority levels, and completion audit logs.
- **FHIR R4 Interoperability**: One-click export of synthetic patient referral journeys as structurally valid HL7 FHIR R4 Bundles (`Patient`, `Organization`, `ServiceRequest`, `Encounter`, `Observation`, `DiagnosticReport`, `Task`, `DocumentReference`).
- **Safety by Design**: Strictly synthetic patient records; no real Protected Health Information (PHI). Strictly non-prescriptive and informational — no automated AI diagnosis.

---

## Technology Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS, Lucide Icons |
| **Client Storage** | IndexedDB, Dexie.js |
| **Backend API** | Python 3.11+, FastAPI, Pydantic v2, Uvicorn |
| **Database** | SQLite, SQLAlchemy ORM |
| **Interoperability** | HL7 FHIR R4 (Synthetic Bundle Export) |

---

## Project Structure

```
CareBridge/
├── backend/                  # FastAPI backend
│   ├── main.py               # Application entrypoint & CORS configuration
│   ├── models.py             # SQLAlchemy models
│   ├── schemas.py            # Pydantic validation schemas
│   ├── database.py           # SQLite connection & session management
│   ├── seed.py               # Deterministic synthetic data generator
│   └── routers/              # Modular API routers
│       ├── patients.py       # Patient directory
│       ├── facilities.py     # Facility directory
│       ├── referrals.py      # Core referral loop & receiving facility actions
│       ├── specialist.py     # Specialist triage & review responses
│       ├── diagnostics.py    # Diagnostic capabilities & requests
│       ├── tasks.py          # Care coordination tasks
│       ├── offline_sync.py   # Batch sync queue
│       └── fhir.py           # FHIR R4 Bundle exporter
├── frontend/                 # React + TypeScript frontend
│   ├── src/
│   │   ├── api/              # Typed REST client & schema definitions
│   │   ├── db/               # Dexie.js offline IndexedDB database
│   │   ├── components/       # UI components & workspaces
│   │   │   ├── Dashboard.tsx
│   │   │   ├── ReferralsPage.tsx
│   │   │   ├── SpecialistWorkspace.tsx
│   │   │   ├── DiagnosticsWorkspace.tsx
│   │   │   ├── FollowUpTasksWorkspace.tsx
│   │   │   ├── OfflineSyncStatus.tsx
│   │   │   ├── FhirExportModal.tsx
│   │   │   └── ...
│   │   └── App.tsx
│   ├── package.json
│   └── vite.config.ts
├── docs/                     # System architecture & data model documentation
│   ├── ARCHITECTURE.md
│   ├── DATA_MODEL.md
│   ├── DECISIONS.md
│   ├── PRODUCT.md
│   └── WORKFLOWS.md
├── AGENTS.md                 # Development & architectural rules
└── test_stage*.py            # Automated regression test suites (Stages 3–10)
```

---

## Quickstart Guide

### 1. Backend Setup

```bash
cd backend
python -m venv venv
# On Windows:
.\venv\Scripts\activate
# On Linux/macOS:
source venv/bin/activate

pip install -r requirements.txt
python seed.py
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```
*Interactive Swagger documentation is available at `http://localhost:8000/docs`.*

### 2. Frontend Setup

```bash
cd frontend
npm install
npm run dev
```
*Frontend dev server runs at `http://localhost:5173` with proxy configured to backend.*

### 3. Running Automated Tests

Run the comprehensive end-to-end demo verification suite:
```bash
python test_stage10_e2e.py
```

Run all stage regression suites:
```bash
pytest test_stage3.py test_stage4.py test_stage5.py test_stage6.py test_stage7.py test_stage8.py test_stage9.py
```

---

## End-to-End Referral Lifecycle

```
[ Frontline Referral (Offline / Online) ]
                 ↓
      [ Batch Sync Queue ]
                 ↓
    [ Receiving Facility Ack ]
                 ↓
     [ Patient Attendance ]
                 ↓
     [ Operational Disposition ]  ("assessed" → awaiting_feedback)
                 ↓
     [ Specialist Feedback ]      (guidance / in-person recommendation)
                 ↓
   [ Diagnostic Coordination ]    (request → schedule → result)
                 ↓
    [ Follow-Up Coordination ]    (ASHA home visit task → completed)
                 ↓
   [ Monotonic Event Audit ]      (immutable sequence verification)
                 ↓
    [ FHIR R4 Bundle Export ]     (standards-compliant synthetic bundle)
```

---

## Regional Synthetic Dataset (Andhra Pradesh & Telangana)

CareBridge is pre-seeded with a geographically grounded healthcare referral network across Andhra Pradesh and Telangana to provide high fidelity for rural-to-tertiary care coordination demonstrations:

- **Primary Care (HSC / PHC)**:
  - *Primary Health Centre Anandapuram* (Visakhapatnam District, AP)
  - *Ayushman Arogya Mandir Sub-Centre Hasanparthy* (Hanumakonda District, Telangana)
- **Secondary Care (CHC / Area Hospital)**:
  - *Community Health Centre Bheemunipatnam* (Visakhapatnam District, AP)
  - *Community Health Centre Wardhannapet* (Warangal District, Telangana)
  - *Area Hospital Narsipatnam* (Anakapalli District, AP)
  - *District Hospital Karimnagar* (Karimnagar District, Telangana)
- **Tertiary & Teaching Referral Apex Hospitals**:
  - *King George Hospital (KGH)* (Visakhapatnam, AP — attached to Andhra Medical College)
  - *Mahatma Gandhi Memorial (MGM) Hospital* (Warangal, Telangana — attached to Kakatiya Medical College)
  - *Government General Hospital (GGH)* (Guntur, AP — attached to Guntur Medical College)
  - *SVRR Government General Hospital / Ruia Hospital* (Tirupati, AP — attached to SV Medical College)

### Public Reference Facilities & Patient Privacy Notice
- **Public Reference Names Only**: Names of real government hospitals and healthcare centres are referenced strictly as public administrative examples to demonstrate realistic referral routing hierarchies (PHC $\rightarrow$ CHC $\rightarrow$ SDH $\rightarrow$ DH/Teaching Hospital).
- **No Live Services or Affiliation**: CareBridge does **not** claim any active affiliation, formal partnership, live system integration, or operational service connection with these institutions.
- **Strictly Synthetic Patient Identities**: All 10 patient identities, demographics, contact numbers (`+91-91234-500xx`), addresses, and clinical presentations are 100% synthetic mock records. No actual patient records, Aadhaar numbers, or protected health information (PHI) are present in the platform.

---

## License & Disclaimer
This software is developed strictly for hackathon demonstration. All clinical records, patients, facilities, and diagnostic observations are synthetic mock data. The system does not claim HIPAA or Indian legal compliance and is strictly informational.
