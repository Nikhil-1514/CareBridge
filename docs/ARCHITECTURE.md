# CareBridge – Architecture Overview

**Modular Monolith**
- Single Git repository with clearly separated packages:
  - `frontend/` (React + TypeScript + Vite)
  - `backend/` (FastAPI + SQLite)
  - `sync/` (Dexie‑based IndexedDB layer + sync agent)
  - `common/` (shared TypeScript/Python models, FHIR utilities)

**Local‑First Capture**
- UI writes referral events to IndexedDB immediately (offline first).
- Each event includes a UUID, timestamp, and a deterministic version number.

**REST API (FastAPI)**
- Idempotent `POST /referrals/sync` accepts a batch of events with client‑generated `event_id`.
- Server deduplicates via `event_id` → ensures safe retries.
- Endpoints expose:
  - `GET /referrals/{id}` – current state
  - `GET /referrals/{id}/timeline` – immutable event list
  - `POST /fhir/export/{id}` – synthetic FHIR R4 bundle

**Synchronization Layer**
- Background sync worker (in the browser) monitors `navigator.onLine` and pushes pending batches.
- Uses exponential back‑off and exponential jitter; respects server `Retry-After` header.

**Data Persistence**
- **SQLite** (backend) stores immutable referral events and current aggregate state.
- **IndexedDB** (frontend) mirrors the same schema via Dexie for offline work.

**Interoperability**
- Accurate synthetic FHIR R4 representation:
  - `Patient` for patient entity
  - `ServiceRequest` for clinical referrals and diagnostic requests
  - `Encounter` only when an actual patient visit is recorded
  - `Observation` and/or `DiagnosticReport` for diagnostic results
  - `Specimen` where applicable
  - `Task` for coordination workflow
  - `DocumentReference` / `Composition` for selected clinical documents
  - `Bundle` for exchange of resources
- Export endpoint returns a JSON Bundle ready for downstream systems.

**Safety & Boundaries**
- No external services; all processing runs locally or within the FastAPI container.
- No AI components; all decisions are manual.

**Diagram**
```mermaid
flowchart LR
    User(("User")) -->|actions| UI["React UI"]
    UI --> Dexie["Dexie.js / IndexedDB"]
    Dexie -->|pending events| Sync["Sync Service"]
    Sync -->|POST /referrals/sync| FastAPI["FastAPI (REST)"]
    FastAPI --> SQLite["SQLite DB"]
    FastAPI --> FHIR["FHIR Export"]
    FastAPI -->|ack + remote data| Sync
    Sync -->|updated records| Dexie
    Dexie -->|refreshed state| UI
```
