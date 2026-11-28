# CareBridge – Data Model (Synthetic)

All data stored, manipulated, or synchronized across CareBridge is strictly synthetic and contains no real Protected Health Information (PHI).

---

## Core Entities (synthetic only)

- **Patient** – Synthetic patient identity and demographic context:
  - `id (UUID)` – primary key
  - `synthetic_id` – unique synthetic identifier (e.g., `SYN-PAT-001`)
  - `name` – synthetic patient name
  - `age` – age in years
  - `sex (M / F / Other)` – biological sex classification
  - `phone` – synthetic placeholder phone number
  - `village` – rural village/community location
  - `clinical_notes` – unstructured context or history recorded by frontline worker
  - `synthetic: true` – explicit synthetic indicator
  - `created_at` – record creation timestamp

- **Facility** – Healthcare service location:
  - `id (UUID)` – primary key
  - `name` – facility name (e.g., `Primary Health Centre Anandapuram`, `Community Health Centre Bheemunipatnam`, `Area Hospital Narsipatnam`, `King George Hospital (KGH)`)
  - `facility_type` – classification (`HSC` | `PHC` | `CHC` | `SDH` | `DH`)
  - `district` – district/administrative division
  - `contact` – synthetic phone/email contact info
  - `capabilities` – summary of clinical capabilities (e.g., `Basic triage, maternal health`, `Inpatient, emergency, surgical, specialist consultations`)
  - `synthetic: true` – explicit synthetic indicator

- **Referral** – Patient referral coordinate between healthcare facilities:
  - `id (UUID)` – primary key (supports client-generated UUID for offline-first creation)
  - `patient_id` – foreign key to `patients.id`
  - `source_facility_id` – foreign key to referring facility
  - `destination_facility_id` – foreign key to destination/receiving facility
  - `reason` – clinical rationale for referral
  - `priority` – clinician-assigned priority (`routine` | `urgent` | `emergency`)
  - `status` – operational lifecycle status (`created` | `awaiting_ack` | `acknowledged` | `attended` | `did_not_attend` | `redirected` | `awaiting_feedback` | `feedback_received` | `clarification_needed` | `follow_up` | `completed` | `cancelled`)
  - `attendance_status` – physical arrival status (`attended` | `no_show`)
  - `attended_at` – server-recorded attendance timestamp
  - `disposition` – receiving facility operational disposition (`assessed` | `redirected` | `did_not_attend` | `unable_to_process`)
  - `disposition_notes` – disposition clinical/operational remarks
  - `synthetic: true` – explicit synthetic indicator
  - `created_at` & `updated_at` – server/device timestamps

- **Referral Event** – Immutable, append-only timeline audit record:
  - `id (Integer)` – autoincrement primary key
  - `referral_id` – foreign key to `referrals.id`
  - `event_id (UUID)` – client-generated unique UUID, preserved across retries for idempotent deduplication
  - `event_type` – event type name (see Event Types below)
  - `description` – human-readable event summary
  - `device_timestamp` – client/device clock timestamp at action creation
  - `server_timestamp` – backend receipt timestamp
  - `server_sequence (int)` – server-assigned strictly monotonically increasing sequence number per referral

- **Specialist Response** – Structured consultant clinical feedback (Stage 5):
  - `id (UUID)` – primary key
  - `referral_id` – foreign key to `referrals.id`
  - `specialist_id` – simulated specialist clinician ID (e.g., `SPEC-DH-01`)
  - `specialist_name` – clinician display name
  - `specialty` – clinical specialty (e.g., `General Medicine`, `Cardiology`, `Obstetrics`)
  - `response_type` – response disposition (`guidance` | `clarification_needed` | `in_person_recommended` | `redirected` | `unable_to_review`)
  - `content` – specialist findings, provisional impressions, or recommendations
  - `recommendations` – operational or clinical follow-up guidance
  - `clarification_questions` – questions if requesting further primary care evaluation
  - `in_person_urgency` – timeframe recommendation (e.g., `within_48h`, `within_1_week`, `routine_opd`)
  - `redirect_facility_id` – optional foreign key if redirecting to alternative higher-tier center
  - `synthetic: true` – explicit synthetic indicator
  - `created_at` – feedback timestamp

- **Diagnostic Capability** – Diagnostic modality offered by a facility (Stage 6):
  - `id (UUID)` – primary key
  - `facility_id` – foreign key to `facilities.id`
  - `service_code` – standardized service identifier (e.g., `USG_ABDOMEN`, `CHEST_XRAY`, `CBC`)
  - `service_name` – readable name (e.g., `Ultrasound Abdomen`, `Chest X-Ray (PA View)`)
  - `category` – modality (`radiology` | `laboratory` | `cardiology` | `pathology` | `other`)
  - `description` – technical or preparation details
  - `synthetic: true`
  - `created_at`

- **Diagnostic Availability Report** – Time-qualified reported availability status for a service (Stage 6):
  - `id (UUID)` – primary key
  - `facility_id` – foreign key to `facilities.id`
  - `service_code` – standardized service identifier
  - `operational_status` – reported status (`operational` | `limited_capacity` | `unavailable` | `maintenance`)
  - `reported_by` – reporting actor provenance (e.g., `Lab In-charge P. Das`)
  - `reported_at` – reporting timestamp
  - `limitations_notes` – operational notes (e.g., `Single sonographer on duty; morning shift only`)
  - `synthetic: true`
  - *Note: Clearly represents self-reported facility operational status, not live verified nationwide inventory.*

- **Diagnostic Request** – Request for a diagnostic service linked to a referral and performing facility (Stage 6):
  - `id (UUID)` – primary key
  - `referral_id` – foreign key to `referrals.id`
  - `patient_id` – foreign key to `patients.id`
  - `facility_id` – foreign key to performing `facilities.id`
  - `service_code` & `service_name` & `category`
  - `clinical_indication` – clinical justification for request
  - `priority` – request urgency (`routine` | `urgent` | `emergency`)
  - `status` – lifecycle state (`requested` | `scheduled` | `completed` | `cancelled`)
  - `scheduled_date` – scheduled appointment date/time
  - `notes` – clinical/operational notes
  - `requesting_actor` – actor requesting the diagnostic service
  - `performing_technician_or_lab` – actor completing the test
  - `completed_at` – completion timestamp
  - `result_summary` – factual observational metadata (strictly informational; no AI diagnosis)
  - `document_reference_id` – synthetic document reference
  - `synthetic: true`
  - `created_at` & `updated_at`

- **Follow-Up Task** – Structured operational coordination task linked to a referral (Stage 8):
  - `id (UUID)` – primary key
  - `referral_id` – foreign key to `referrals.id`
  - `patient_id` – foreign key to `patients.id`
  - `title` – task headline (min 3 chars)
  - `description` – operational instructions and context
  - `task_type` – category (`clarification` | `diagnostic_coordination` | `patient_followup` | `referral_coordination` | `other`)
  - `priority` – urgency (`routine` | `urgent` | `emergency`)
  - `status` – lifecycle state (`open` | `in_progress` | `completed` | `cancelled`)
  - `assigned_actor_role` – simulated role (`asha_worker` | `anm_nurse` | `chc_coordinator` | `medical_officer` | `diagnostic_desk`)
  - `assigned_actor_name` – actor display name (e.g., `Sunita Devi (ASHA)`, `Sister Teresa (ANM)`)
  - `due_date` – target completion date (YYYY-MM-DD)
  - `completion_notes` – outcome summary or cancellation rationale
  - `completed_at` – completion timestamp
  - `completed_by` – completing actor name
  - `client_event_id` – client UUID for idempotent submission and timeline deduplication
  - `synthetic: true` – explicit synthetic indicator
  - `created_at` & `updated_at` – audit timestamps

- **Local Persistence (Dexie.js / IndexedDB)**:
  - `drafts` – unsent local drafts: `id`, `patient_id`, `source_facility_id`, `destination_facility_id`, `reason`, `priority`, `created_at`, `updated_at`.
  - `syncQueue` – queued offline submissions: `id (client UUID)`, `event_id (client UUID)`, `status (pending | syncing | synced | failed | conflict)`, `attempt_count`, `last_error`, `payload`, `created_at`.
  - `cachedPatients` & `cachedFacilities` – cached synthetic directory for offline form completion.

---

## Event Types

All state transitions and key interactions are recorded in the append-only `referral_events` audit table:

- `ReferralCreated` – Initial referral creation (captures patient, source, destination, priority, reason)
- `FacilityAcked` – Destination facility acknowledges receipt of referral
- `PatientAttended` – Patient attendance or non-attendance recorded at receiving facility
- `OperationalDisposition` – Destination facility records operational disposition (`assessed`, `redirected`, `did_not_attend`, `unable_to_process`)
- `SpecialistFeedback` – Consultant records clinical guidance or recommendations
- `ClarificationRequest` – Specialist requests clarifying diagnostic or clinical context
- `ClarificationResponse` – Referring frontline clinician submits requested clarification
- `DiagnosticScheduled` – Diagnostic test is scheduled at performing facility
- `DiagnosticResult` – Diagnostic procedure completed and factual observational findings recorded
- `FollowUpTask` – Frontline follow-up task generated
- `TaskCompleted` – Follow-up task marked completed by frontline worker

---

## Relationships

- One **Patient** → many **Referrals**
- One **Patient** → many **Diagnostic Requests**
- One **Facility** → many **Referrals** (as source)
- One **Facility** → many **Referrals** (as destination)
- One **Facility** → many **Diagnostic Capabilities**
- One **Facility** → many **Diagnostic Availability Reports**
- One **Facility** → many **Diagnostic Requests**
- One **Referral** → many **Referral Events** (append-only timeline)
- One **Referral** → many **Specialist Responses**
- One **Referral** → many **Diagnostic Requests**
- One **Referral** → many **Follow-Up Tasks**
- One **Patient** → many **Follow-Up Tasks**
- Each **Referral Event** is captured locally (IndexedDB) when offline and synchronized to the central SQLite database with idempotent deduplication by `event_id`.

---

## FHIR R4 Mapping (synthetic)

| CareBridge Entity | FHIR Resource | Description |
|---|---|---|
| Patient | `Patient` | Demographics, identifier, synthetic marker |
| Referral (clinical) | `ServiceRequest` | Clinical referral request from source to destination facility |
| Diagnostic Request | `ServiceRequest` | Requisition for diagnostic radiology/lab modality |
| Actual patient visit | `Encounter` | Attendance record at receiving facility |
| Diagnostic results | `Observation` / `DiagnosticReport` | Observational findings and test status metadata |
| Specialist feedback | `DocumentReference` / `Composition` | Consultant guidance and follow-up recommendations |
| Coordination workflow / follow‑up | `Task` | Actionable task assigned to frontline community health worker |
| Export bundle | `Bundle` | Synthetic FHIR R4 collection bundle for interoperability demonstration |

*All identifiers are UUIDs; no real PHI is ever processed or stored. The system is designed to be lightweight, offline-resilient, and strictly informational.*
