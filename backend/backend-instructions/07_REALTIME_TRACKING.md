# 07 — Socket.IO, routing and tracking simulation

## Objective
Deliver and verify this single backend increment without implementing later phases.

## Prerequisites
- Read README.md, 00_WORKFLOW.md and PROGRESS.md.
- 06_DISPATCH.md must be APPROVED.

## Implementation instructions
- Authenticate socket connections and authorize every incident room subscription and role-specific outgoing payload. Do not broadcast patient/location data globally.
- Emit scoped incident status, assignment and timestamped position updates only after durable state changes. Publish a documented event contract and a REST snapshot for reconnection.
- Use OSRM routes for pickup/hospital legs; validate external responses, add timeouts and retain saved route fixtures. Label estimated ETA as no-live-traffic estimate.
- Implement opt-in demo simulator that advances along saved route geometry approximately every two seconds, starts only on authorized demo action, and stops reliably. Save latest position/time; do not imply real GPS.
- Distinguish stale/no-position/route-unavailable states, and support reconnect fetching snapshot before resuming live updates.

## Acceptance criteria
- [ ] Two authorized sessions see updates and an unauthorized socket cannot join or receive them.
- [ ] Simulated position follows route; disconnect/reconnect recovers; route failure uses labelled fixture or unknown estimate; simulator stops and cannot leak rooms.

## Out of scope
No real GPS tracking or live ambulance integration.

## Gate
Run relevant tests using the actual repository scripts; record pass/fail/not run. Update PROGRESS.md and stop for owner review. Next: 08_HOSPITAL_HANDOFF.md. Do not execute it without explicit approval.
