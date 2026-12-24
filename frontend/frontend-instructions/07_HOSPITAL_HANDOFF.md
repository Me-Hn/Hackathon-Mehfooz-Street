# 07 — Hospital handoff and readiness

Continue the assigned incident after pickup and add the receiving hospital console.

## Implementation

- Let assigned staff select the destination and send the handoff through `POST /incidents/:id/handoff`. Use a verified destination source or the approved seeded demo hospital. Reuse the idempotency key on retry of the same request. Keep any patient summary fictional and limited to the handoff.
- Switch to the hospital route when there is a confirmed destination and matching route data. Remove the previous leg's route and ETA when the destination changes. Keep missing ETA unknown.
- Load `GET /hospitals/:id/alerts` for the selected authorized hospital. Subscribe with `hospital:subscribe` and refresh the inbox on `hospital:alert`. Submit acknowledgment and readiness through the existing acknowledgment endpoint. Reflect `incident:handoff` and the corresponding REST state in the assigned staff view.
- Show sent, acknowledged, ready, unknown and unavailable as distinct states. Use the existing status endpoint to record arrival and close the case where permitted.

## Acceptance criteria

- [ ] The selected hospital receives the alert, acknowledges it and reports readiness. Assigned staff see the result in a separate session.
- [ ] Another hospital cannot access the alert. Changing destinations clears the earlier route and supersedes the earlier alert. The authorized close action finishes the demo incident.

Follow [the workflow](00_WORKFLOW.md) and stop for review.
