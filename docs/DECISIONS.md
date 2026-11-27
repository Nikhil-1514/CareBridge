# CareBridge – Key Decisions

| Decision | Rationale | Status |
|----------|-----------|--------|
| **Modular monolith** over micro‑services | Simpler deployment for a hackathon; fits the limited MVP scope. | ✅ Adopted |
| **Local‑first UI** with Dexie.js | Referral drafting, local saving, cached records, and local history work offline; server acknowledgement, specialist feedback, fresh availability, and sync require connectivity. | ✅ Adopted |
| **Idempotent sync API** | Enables safe retries; duplicate events are deduplicated by `event_id`. Idempotency does not guarantee conflict‑free merges — concurrent edits are detected and flagged for resolution. | ✅ Adopted |
| **Synthetic data only** | Avoids PHI handling, compliance overhead, and speeds up prototyping. | ✅ Adopted |
| **No AI components** | Keeps stack lightweight and respects project boundaries. | ✅ Adopted |
| **SQLite backend** | Lightweight, zero‑config, suitable for single‑node prototype. | ✅ Adopted |
| **FHIR R4 export (synthetic)** | Provides interoperability foundation without real patient data. | ✅ Adopted |
| **Tailwind CSS** for styling | Fast utility‑first styling, minimal configuration. | ✅ Adopted |
| **React + Vite** for rapid development | Hot‑module reload, fast builds, suited for hackathon cadence. | ✅ Adopted |
