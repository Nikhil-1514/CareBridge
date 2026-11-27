# CareBridge – Workflows

## Referral Capture (Offline)
1. Front‑line worker selects **Create Referral**.
2. Enters synthetic patient details, selects target facility, adds brief description.
3. UI stores a **ReferralCreated** event in IndexedDB with a UUID.
4. Event is added to a local pending‑sync queue.

**FHIR Mapping**: ReferralCreated maps to a `ServiceRequest` (clinical referral) when exported.

## Synchronization (Retry‑Safe)
1. Sync agent watches `navigator.onLine`.
2. When online, batches pending events and `POST /referrals/sync`.
3. Server deduplicates via `event_id`; returns success list.
4. On success, events are marked **synced** locally.
5. On failure, exponential back‑off retries.

**Event Design**: Events are append‑only, each with a client‑generated `event_id` (UUID). Retries reuse the same `event_id`. Backend enforces deduplication. Timestamps are recorded both on client (`timestamp`) and server receipt (`server_timestamp`). Ordering does not rely solely on device clocks; server assigns sequence numbers. Conflicts are flagged and must be resolved; they are never silently overwritten. Sync failures never cause local data loss.

## Facility Acknowledgement
1. Facility user fetches pending referrals via `GET /referrals?status=awaiting_ack`.
2. Marks **FacilityAcked** event (attendance, datetime).
3. Event pushed back through sync to update timeline.

**FHIR Mapping**: FacilityAcked maps to an `Encounter` **only when an actual patient visit occurs**; otherwise it remains a simple event.

## Specialist Feedback Loop
1. Specialist queries `GET /referrals?status=awaiting_feedback`.
2. Reviews referral, adds **SpecialistFeedback** event with notes.
3. May add **ClarificationRequest** event; frontline worker must respond.
4. Feedback event syncs back to device.

**FHIR Mapping**: SpecialistFeedback maps to a `DocumentReference`/`Composition` (clinical document) rather than a generic `Observation`. ClarificationRequest maps to a `Task`.

## Diagnostic Coordination
1. Facility exposes synthetic **DiagnosticAvailability** reports (provenance‑tagged timestamps, capability description, operational status: operational, limited_capacity, unavailable, maintenance). These represent staff-reported status rather than live verified inventory.
2. Clinical team initiates a diagnostic request linked to a referral → creates `DiagnosticRequest` (status: `requested`) and appends **DiagnosticScheduled** event to timeline.
3. Facility diagnostic desk confirms an appointment slot (status: `scheduled`) with appointment date/prep instructions.
4. On investigation completion, observational findings and report ID are recorded (status: `completed`) → appends **DiagnosticResult** event to timeline. All findings are strictly observational/non-AI interpreted.
5. Requests can be cancelled with recorded rationale before completion.

**FHIR Mapping**: `DiagnosticRequest` creation/scheduling maps to a `ServiceRequest` (and optionally `Appointment`). Completed results map to `Observation` and/or `DiagnosticReport`.

## Follow‑Up & Care Coordination Tasks (Stage 8)
1. **Explicit Creation**: Coordination tasks are created from referral journeys (specialist clarification follow-up, diagnostic appointment prep/transport, frontline ASHA home visits, or referral logistics) rather than automatically spamming redundant tasks for every event.
2. **Assignment & Categorization**: Each task is categorized (`patient_followup`, `diagnostic_coordination`, `clarification`, `referral_coordination`, `other`) and assigned to a simulated operational role (`asha_worker`, `anm_nurse`, `chc_coordinator`, `medical_officer`, `diagnostic_desk`) with an optional target due date and priority (`routine`, `urgent`, `emergency`).
3. **Audit Trail on Creation**: When created, a **FollowUpTask** event is appended to the referral's append-only audit timeline with device/server timestamps and monotonic server sequence.
4. **Lifecycle State Transitions**:
   - `open` → `in_progress` (frontline worker begins action)
   - `open` or `in_progress` → `completed` (action completed with recorded notes, timestamp, and actor name)
   - `open` or `in_progress` → `cancelled` (terminal state with recorded rationale)
   - Terminal guards prevent invalid state changes once completed or cancelled.
5. **Audit Trail on Completion**: Transition to `completed` automatically appends a **TaskCompleted** event to the referral timeline with the completing actor and outcome summary.

**FHIR Mapping**: `FollowUpTask` entity maps to a FHIR R4 `Task` resource (`status`: requested / in-progress / completed / cancelled, `priority`, `intent`: order).

## Export to FHIR R4 (Stage 9)
1. User clicks **Export FHIR R4** on any referral detail view.
2. UI calls `GET /api/referrals/{referral_id}/fhir` (or `POST /api/fhir/export/{referral_id}`).
3. Server generates and returns a structurally valid HL7 FHIR R4 `Bundle` (`type: collection`).
4. UI opens the dedicated FHIR export viewer with formatted JSON, syntax viewer, copy to clipboard, and one-click JSON file download.
5. Resources mapped with strict semantic accuracy:
   - `Patient`: Demographics, synthetic identifier, and non-PHI metadata.
   - `Organization`: Source and destination healthcare facilities.
   - `ServiceRequest`: Clinical referral with SNOMED category (`3457005`), priority mapping, and intent (`order`).
   - `Encounter`: Only generated when actual attendance occurred (`attended_at`), capturing ambulatory encounter and operational disposition.
   - `ServiceRequest` (diagnostic): Requisition orders for requested laboratory/radiology procedures.
   - `Observation` & `DiagnosticReport`: Factual observational result summaries and synthetic report references.
   - `Task`: Frontline care coordination and follow-up work items with FHIR status mappings.
   - `DocumentReference`: Specialist consultation impressions and guidance notes.

## Offline vs Online Boundaries
- **Available offline**: referral drafting, local saving, cached synthetic patient records, local referral history, pending sync queue.
- **Require connectivity**: server acknowledgement, remote specialist feedback, fresh facility availability reports, synchronization.

## Diagnostic Workflow Clarification
- Facility capability, reported availability, and verified operational availability are distinct. Availability reports carry provenance and timestamps; live real‑time availability is not claimed.

## Specialist & Follow‑up Clarification
- Separate clinical response, clarification request, operational task, and referral event. Follow‑up tasks are generated according to defined workflow rules, not assumed for every feedback.

## End‑to‑End Cycle & Demo Walkthrough (Stage 10)
`Offline Draft → Sync Queue → Ack → Attendance → Disposition → Specialist Review → Diagnostic Coordination → Follow‑Up Task → Audit Trail Verification → FHIR R4 Bundle Export`

All operational steps are:
1. **Idempotent and deterministic**: duplicate submissions using client UUIDs and event IDs do not corrupt state or emit duplicate audit events.
2. **Auditable**: every state transition appends an append-only `ReferralEvent` with monotonically ordered sequence numbers.
3. **Synthetic by design**: all records strictly adhere to non-PHI synthetic data rules with prominent UI and bundle disclaimers.
4. **Resilient**: offline IndexedDB Dexie tables protect frontline staff against intermittent connectivity, with batch synchronization on reconnection.
5. **Standardized**: synthetic journeys serialize into structurally valid FHIR R4 bundles with correct cross-resource resolution.
