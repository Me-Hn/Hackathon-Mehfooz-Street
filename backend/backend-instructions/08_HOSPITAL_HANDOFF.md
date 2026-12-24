# 08 — Hospital pre-arrival alerts

## Objective
Deliver and verify this single backend increment without implementing later phases.

## Prerequisites
- Read README.md, 00_WORKFLOW.md and PROGRESS.md.
- 07_REALTIME_TRACKING.md must be APPROVED.

## Implementation instructions
- Authorize destination selection and update after pickup. Store destination and handoff alert transactionally; audit changes and notify only selected hospital staff.
- Create pre-arrival alert with case identifier, timestamp, estimated arrival and fictional minimal patient-needs summary supplied by authorized demo staff. Do not generate medical triage advice.
- Expose hospital inbox and explicit acknowledgment/readiness action. Distinguish sent, acknowledged and readiness states; alert delivery does not establish capacity.
- Emit scoped updates to hospital/dispatcher. Include retry/idempotency, unavailable hospital behavior and destination change handling; retain historical alerts without exposing them to unrelated hospitals.
- After arrival, allow authorized closure and release ambulance according to valid state transitions.

## Acceptance criteria
- [ ] Hospital receives advance alert for assigned destination; can acknowledge and report readiness; dispatch sees it.
- [ ] Wrong hospital cannot read/acknowledge; duplicate retry remains one alert; missing ETA/readiness remains unknown and is never misrepresented.

## Out of scope
No hospital integration or guarantee of treatment; use fictional data.

## Gate
Run relevant tests using the actual repository scripts; record pass/fail/not run. Update PROGRESS.md and stop for owner review. Next: 09_MODERATION.md. Do not execute it without explicit approval.
