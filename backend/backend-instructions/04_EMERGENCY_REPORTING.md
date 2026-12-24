# 04 — Emergency reports, location and incident access

## Objective
Deliver and verify this single backend increment without implementing later phases.

## Prerequisites
- Read README.md, 00_WORKFLOW.md and PROGRESS.md.
- 03_AUTHORIZATION.md must be APPROVED.

## Implementation instructions
- Implement authenticated citizen create/read endpoints with validated category, pickup coordinates, landmark/entrance and short optional notes. Do not collect unnecessary patient identifiers.
- Allow manually placed pickup pin and GPS-derived coordinates through the same API; reject out-of-range coordinates and retain server timestamps.
- Create incident and original report atomically; support idempotency to avoid retries creating duplicate records. Citizen can see only their own reports/authorized incidents.
- Use explicit incident states such as REQUESTED, SEARCHING, ASSIGNED, EN_ROUTE, PICKED_UP, TO_HOSPITAL, ARRIVED, CLOSED/CANCELLED as a proposed vocabulary; reconcile with schema and document transitions before coding.
- Return a truthful pending status, not a promise that an ambulance has been dispatched.

## Acceptance criteria
- [ ] Valid report creates one incident and one report; retry with same idempotency key does not duplicate; invalid pin or unauthorized access rejected.
- [ ] No active assignment is implied on creation. Test status response and audit trail.

## Out of scope
No dispatch or duplicate merging yet.

## Gate
Run relevant tests using the actual repository scripts; record pass/fail/not run. Update PROGRESS.md and stop for owner review. Next: 05_DUPLICATE_REPORTS.md. Do not execute it without explicit approval.
