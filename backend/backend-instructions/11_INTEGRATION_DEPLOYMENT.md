# 11 — End-to-end testing, Docker and demo deployment

## Objective
Deliver and verify this single backend increment without implementing later phases.

## Prerequisites
- Read README.md, 00_WORKFLOW.md and PROGRESS.md.
- 10_DONOR_READINESS.md must be APPROVED.

## Implementation instructions
- Run existing lint/typecheck/build/tests and add a full scenario covering report, duplicate suggestion, provider fallback, acceptance, tracking, hospital acknowledgment, moderation and donor flow.
- Document API endpoints, request/response examples, Socket.IO event payloads, error codes and demo seed/login procedure. Keep backend contract aligned with frontend.
- Validate Docker image, environment variable schema, health/readiness, graceful shutdown, restricted CORS, scoped sockets and secret-free logs. Avoid logging sensitive patient/location details.
- Prepare Railway deployment and Vercel/Supabase connection instructions using actual project settings; deploy only with user authorization and credentials. Verify HTTPS, database connectivity, realtime updates and availability limits before claiming readiness.
- Ensure simulated mode is prominent, fixture routes available offline from routing provider, and no actual emergency service integrations implied.

## Acceptance criteria
- [ ] Full scenario passes on test fixtures; record commands/results and unresolved defects. Docker health and two-session scoped sockets verified or explicitly marked blocked.
- [ ] Provide final launch checklist and limitations; no unsupported uptime promises. Never label a hackathon demo production emergency-ready.

## Out of scope
Do not deploy publicly without authorization; no real patients, donors or dispatch.

## Gate
Run relevant tests using the actual repository scripts; record pass/fail/not run. Update PROGRESS.md and stop for owner review. Next: None; prepare final project handover.. Do not execute it without explicit approval.
