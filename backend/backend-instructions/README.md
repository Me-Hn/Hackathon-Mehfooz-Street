# Mehfooz — Backend implementation instructions
This packet is an incremental work plan for the existing backend, not a replacement boilerplate. It follows the saved Mehfooz tech stack and visual gap guide (gaps 1, 2, 3, 4, 7, 11, 12). The code repository was not supplied when this packet was written. Confirm repository-specific commands and schema during Step 01.

## Install and run the process
1. Extract the ZIP. Copy this folder into your repository as `docs/backend-instructions/` (or another path you explicitly tell your coding agent).
2. Give the coding agent this instruction:
   > Read docs/backend-instructions/README.md, 00_WORKFLOW.md, PROGRESS.md, and the first pending numbered task. Execute that task only. Follow repository instructions, test, update PROGRESS.md and stop for my review. Do not implement the next task until I explicitly approve.
3. Review the changes and test results. Ask for fixes if necessary. Approve and commit the step, then say:
   > Read the workflow and progress ledger. Execute the next pending task only. Test, record results and stop.
4. Repeat until all tasks are approved. Never give the agent the entire implementation as a single task.

## Approved stack from project notes
Node.js + Fastify + TypeScript; Supabase PostgreSQL/PostGIS and Supabase Auth; Socket.IO; OSRM for road routing; Docker; Railway for proposed backend hosting. Client: React/Vite/TypeScript, MapLibre. Follow actual installed versions; do not migrate libraries silently.

## Task order
- [01_REPOSITORY_AUDIT.md](01_REPOSITORY_AUDIT.md) — Audit the existing boilerplate
- [02_DATABASE.md](02_DATABASE.md) — Database schema and migrations
- [03_AUTHORIZATION.md](03_AUTHORIZATION.md) — Authentication and role-based access
- [04_EMERGENCY_REPORTING.md](04_EMERGENCY_REPORTING.md) — Emergency reports, location and incident access
- [05_DUPLICATE_REPORTS.md](05_DUPLICATE_REPORTS.md) — Duplicate detection and linking
- [06_DISPATCH.md](06_DISPATCH.md) — Cross-provider dispatch and acceptance
- [07_REALTIME_TRACKING.md](07_REALTIME_TRACKING.md) — Socket.IO, routing and tracking simulation
- [08_HOSPITAL_HANDOFF.md](08_HOSPITAL_HANDOFF.md) — Hospital pre-arrival alerts
- [09_MODERATION.md](09_MODERATION.md) — Suspicious report review
- [10_DONOR_READINESS.md](10_DONOR_READINESS.md) — Opt-in donor registration and requests
- [11_INTEGRATION_DEPLOYMENT.md](11_INTEGRATION_DEPLOYMENT.md) — End-to-end testing, Docker and demo deployment
 
All location, patient, hospital, ambulance and donor data in the demo must be fictional. The project is a hackathon simulation, not a substitute for an emergency service. If a real incident occurs, use established emergency channels.
