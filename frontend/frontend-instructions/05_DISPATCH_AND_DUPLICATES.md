# 05 — Dispatcher offers and duplicate review

Connect the dispatch canvas to the provider-scoped API.

## Implementation

- Populate the incident queue from `GET /dispatch/offers`. Use an explicit refresh for newly arriving offers, since incident-room updates concern subscribed cases. Answer with `ACCEPT`, `DECLINE` or `BUSY` through the existing offer response route.
- Show available details from the offer and confirmed receipt. Reconcile expired, already handled or conflicting offers with a fresh read. Use a demo driver supplied by the approved fixture if needed. Verify whether a picker has an authorized data source before adding one.
- Show scoped suggestions from `GET /duplicate-suggestions`. Submit `LINK` or `KEEP_SEPARATE` from an explicit review action where permitted. Show distance and time separation if present in the response. Keep urgent dispatch controls available during review.

## Acceptance criteria

- [ ] Provider A marks an offer busy and provider B accepts the next offer. Assignment is confirmed in the citizen view only after provider acceptance.
- [ ] A provider cannot act on another provider's offer. Duplicate suggestions can be linked or kept separate by an authorized reviewer. Conflicts leave the queue consistent.

Follow [the workflow](00_WORKFLOW.md) and stop for review.
