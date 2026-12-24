# 04 — Citizen pickup and emergency report

Extend the signed-in citizen view with a mobile-first request flow.

## Implementation

- Let the citizen choose the pickup pin manually or request browser geolocation after an explicit action. Keep manual selection available when permission is denied. Collect the backend-supported category, landmark or entrance and optional notes.
- Submit `POST /reports` with an `Idempotency-Key` for each submission intent. Keep that key and payload for a retry of the same attempt. Use the returned incident ID with `GET /incidents/:id` and `POST /incidents/:id/dispatch`.
- Keep pending provider confirmation, confirmed assignment and no available ambulance distinct. If the report succeeds but dispatch fails, offer a dispatch retry for the same incident. Preserve the form on input errors.

## Acceptance criteria

- [ ] A citizen can complete the flow on a phone with geolocation denied and can reopen their authorized incident.
- [ ] A lost report response can be retried without creating a duplicate. A dispatch failure can be retried without resubmitting the report. An unrelated signed-in user cannot view the case.

Follow [the workflow](00_WORKFLOW.md) and stop for review.
