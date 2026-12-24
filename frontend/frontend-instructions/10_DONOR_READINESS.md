# 10 — Optional donor readiness

Start after the core demo is approved and the owner selects this follow-up.

## Implementation

- Use the caller's backend donor capability and the existing donor profile routes. Require explicit opt-in for the fictional demo profile and provide a withdrawal action.
- Render the private donor inbox and its interest or decline actions. Use the existing hospital blood-request routes to create idempotent requests, show aggregate responses and close requests. Keep identities and contact information out of the hospital UI.
- Label every response as simulated interest. Show expired, closed and withdrawn states where available from the API.

## Acceptance criteria

- [ ] Authorized demo users can opt in, respond and withdraw. Hospital staff see aggregate interest for their scoped requests.
- [ ] Unauthorized accounts cannot read private alerts. Expired or closed requests and withdrawn profiles follow backend eligibility.

Follow [the workflow](00_WORKFLOW.md) and stop for review.
