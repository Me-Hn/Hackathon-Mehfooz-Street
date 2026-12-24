# 03 — Authentication and role-based access

## Objective
Deliver and verify this single backend increment without implementing later phases.

## Prerequisites
- Read README.md, 00_WORKFLOW.md and PROGRESS.md.
- 02_DATABASE.md must be APPROVED.

## Implementation instructions
- Use Supabase Auth and backend token validation using the project's supported verification approach; validate token issuer, expiration and audience as appropriate.
- Load trusted profile and membership data from the database. Never accept privileged role or organization identity from a client payload.
- Define citizen, dispatcher, driver, hospital staff, moderator and donor capability. Donor can be an opt-in citizen capability. Grant elevated roles only through trusted provisioning; users may not self-promote.
- Implement Fastify authentication and authorization helpers, standardized 401/403 responses, and object-level permission checks. Scope access by organization, hospital or assigned incident.
- Set up fictional users via documented fixture/provisioning steps; do not include live passwords or tokens.

## Acceptance criteria
- [ ] Valid user works; expired/invalid/missing token rejected; cross-provider, cross-hospital and unrelated incident access denied.
- [ ] Role assignment cannot be changed by an ordinary client. Test using isolated fixtures.

## Out of scope
No real identity verification or public onboarding beyond agreed demo.

## Gate
Run relevant tests using the actual repository scripts; record pass/fail/not run. Update PROGRESS.md and stop for owner review. Next: 04_EMERGENCY_REPORTING.md. Do not execute it without explicit approval.
