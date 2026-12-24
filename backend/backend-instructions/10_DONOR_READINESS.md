# 10 — Opt-in donor registration and requests

## Objective
Deliver and verify this single backend increment without implementing later phases.

## Prerequisites
- Read README.md, 00_WORKFLOW.md and PROGRESS.md.
- 09_MODERATION.md must be APPROVED.

## Implementation instructions
- Add opt-in donor profile with self-reported blood group, broad area, availability and consent/withdrawal. Avoid exposing personal contact/location publicly.
- Permit authorized hospital staff to create a fictional verified demo blood request with requested group, area, and expiry; acknowledge verification is simulated.
- Match consented available donors by requested group and broad area; send private in-app alerts, not external unsolicited messages. Donors can respond interested/declined.
- Keep clinical compatibility/eligibility and actual donation confirmation with healthcare staff; never imply a potential match is medically cleared.
- Provide request close/expiry, donor withdrawal and scoped access controls; deduplicate alerts.

## Acceptance criteria
- [ ] Opt-in is required; matching request reaches only appropriate opted-in donors; withdrawals stop new alerts and expiry closes requests.
- [ ] No unauthorized access to donor profile/contact; response does not imply actual donation or clinical clearance.

## Out of scope
No clinical advice, real contact campaigns or patient/donor PII in examples.

## Gate
Run relevant tests using the actual repository scripts; record pass/fail/not run. Update PROGRESS.md and stop for owner review. Next: 11_INTEGRATION_DEPLOYMENT.md. Do not execute it without explicit approval.
