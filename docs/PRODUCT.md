# CareBridge – Product Overview

**Goal**: Close the rural referral loop by enabling frontline health workers, receiving facilities, and specialists to collaborate on patient referrals despite intermittent connectivity.

**Key Users**
- **Front‑line workers** – capture referrals in the field, record attendance, and receive follow‑up tasks.
- **Receiving facilities** – acknowledge receipt, schedule diagnostics, and provide feedback.
- **Specialists** – review referrals, add clarifications, and return diagnostic recommendations.

**Core MVP Features** (see `WORKFLOWS.md` for detailed flow)
- Role‑based workspaces
- Synthetic patient records
- Referral creation & tracking with event timeline
- Facility acknowledgement & attendance
- Specialist feedback & clarification
- Diagnostic coordination (availability view)
- Follow‑up task generation
- Offline referral capture + retry‑safe sync
- Export to synthetic FHIR R4 bundles

**Offline Boundaries**
- **Available offline**: referral drafting, local saving, previously cached synthetic records, local referral history, pending sync queue.
- **Require connectivity**: server acknowledgement, remote specialist feedback, fresh facility availability, synchronization.

**Demo Authentication**
- Role switching in the prototype is a simulated demonstration mechanism, not production authentication or access control.

**Non‑Goals** (strict boundaries)
- No real PHI, AI diagnosis/prescribing, production ABDM, or external government APIs.
- No micro‑service architecture beyond the modular monolith.

**Success Metrics for Hackathon**
- Demonstrable offline referral capture and sync.
- End‑to‑end referral lifecycle from creation to specialist feedback.
- Exportable FHIR bundle shown in UI.
