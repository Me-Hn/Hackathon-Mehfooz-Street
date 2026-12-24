# 05 — Duplicate detection and linking

## Objective
Deliver and verify this single backend increment without implementing later phases.

## Prerequisites
- Read README.md, 00_WORKFLOW.md and PROGRESS.md.
- 04_EMERGENCY_REPORTING.md must be APPROVED.

## Implementation instructions
- Use PostGIS distance/time/category criteria to suggest possible existing incidents; document configurable demo thresholds and ensure valid independent reports remain possible.
- Do not silently merge or reject emergencies based only on distance. Record separate reports and suggest linking to a dispatcher/moderator; retain original reporter and timestamps.
- Provide authorized review actions for linking or keeping separate. Link transactionally; preserve report ownership and history; avoid merging two already-dispatched cases automatically.
- Return only minimal candidate metadata to authorized staff; citizens must not see other citizens' private details.

## Acceptance criteria
- [ ] Nearby matching reports flagged; distant or unrelated reports remain independent; staff can preserve distinct cases.
- [ ] Linking retains both original reports and cannot produce duplicate active assignments; unauthorized review fails.

## Out of scope
No automated fraud decisions.

## Gate
Run relevant tests using the actual repository scripts; record pass/fail/not run. Update PROGRESS.md and stop for owner review. Next: 06_DISPATCH.md. Do not execute it without explicit approval.
