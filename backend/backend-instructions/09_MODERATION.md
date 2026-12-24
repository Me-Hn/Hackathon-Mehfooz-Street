# 09 — Suspicious report review

## Objective
Deliver and verify this single backend increment without implementing later phases.

## Prerequisites
- Read README.md, 00_WORKFLOW.md and PROGRESS.md.
- 08_HOSPITAL_HANDOFF.md must be APPROVED.

## Implementation instructions
- Add separate moderation flag/review state and audit fields; suspicious patterns are review signals, not proof of fraud.
- Use configurable simple signals (e.g., repeated submissions); explain signals to authorized moderators without exposing private data unnecessarily.
- Implement queue and human review actions: dismiss, investigate, or mark reviewed with reason. Maintain independent dispatch workflow for urgent requests.
- Ensure abuse protection and rate limiting avoid intentional blocking of urgent legitimate reports; document any operational limits and apply safe error messaging.

## Acceptance criteria
- [ ] Flagged urgent incident remains eligible for dispatch in parallel; repeated submissions can be flagged but not auto-rejected.
- [ ] Citizen cannot read moderation queue; changes have reviewer/timestamp/reason; false positive can be cleared.

## Out of scope
No automated rejection, blacklisting or real-world enforcement.

## Gate
Run relevant tests using the actual repository scripts; record pass/fail/not run. Update PROGRESS.md and stop for owner review. Next: 10_DONOR_READINESS.md. Do not execute it without explicit approval.
