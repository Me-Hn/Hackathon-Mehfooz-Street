# 06 — Cross-provider dispatch and acceptance

## Objective
Deliver and verify this single backend increment without implementing later phases.

## Prerequisites
- Read README.md, 00_WORKFLOW.md and PROGRESS.md.
- 05_DUPLICATE_REPORTS.md must be APPROVED.

## Implementation instructions
- Use PostGIS to shortlist available ambulances and OSRM travel-time estimates where available. Treat missing routing as unknown or documented demo fallback rather than invented live ETA.
- Offer an incident to an eligible provider; model pending offer, accepted, declined/expired states. Only an authorized dispatcher can accept/decline for that provider.
- On decline, explicit busy or configured timeout, move to next eligible provider; if none available show unassigned/no confirmed response. Never claim assistance confirmed before acceptance.
- Use transactions/constraints for idempotent concurrent accepts, one active assignment per case/vehicle, and consistent ambulance availability. Record status history.
- Allow assigned driver/dispatcher to advance valid dispatch states only. Implement cancellation with audit trail and appropriate release of vehicle.

## Acceptance criteria
- [ ] Demo provider A declines/busy and provider B accepts; citizen sees confirmed assignment only afterward.
- [ ] Concurrent acceptance cannot double-book; invalid transitions, unrelated organization access, repeat actions and no-availability path tested.

## Out of scope
No background autonomous real dispatch; demo participants only.

## Gate
Run relevant tests using the actual repository scripts; record pass/fail/not run. Update PROGRESS.md and stop for owner review. Next: 07_REALTIME_TRACKING.md. Do not execute it without explicit approval.
