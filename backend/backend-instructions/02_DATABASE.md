# 02 — Database schema and migrations

## Objective
Deliver and verify this single backend increment without implementing later phases.

## Prerequisites
- Read README.md, 00_WORKFLOW.md and PROGRESS.md.
- 01_REPOSITORY_AUDIT.md must be APPROVED.

## Implementation instructions
- Plan incremental, version-controlled migrations for Supabase PostgreSQL and PostGIS; inspect existing migration tooling first.
- Model profiles, provider organizations and memberships, ambulances, hospitals and hospital memberships, incidents, reports, assignments, status history, latest vehicle position, and hospital alerts. Defer donor/moderation-specific tables to their phases if not needed yet.
- Use foreign keys, timestamps, explicit status constraints, useful indexes and spatial point SRID 4326. Document longitude/latitude ordering and coordinate validation.
- Enforce at most one active assignment per incident and one active assignment per ambulance using database constraints/transactions. Keep separate incident and offer states. Define row access policies; no public reads of sensitive rows, and never expose a service-role key to clients.
- Provide minimal fictional demo fixtures (two providers, ambulances, hospital) via an idempotent seed. Do not populate a live database without permission.

## Acceptance criteria
- [ ] Migration applies on an approved development database or local test DB and schema constraints can be verified.
- [ ] Test invalid references, competing active assignments, spatial queries and seed reruns; record any blocked migration checks.

## Out of scope
No API endpoints beyond existing health. No destructive migration on an existing database.

## Gate
Run relevant tests using the actual repository scripts; record pass/fail/not run. Update PROGRESS.md and stop for owner review. Next: 03_AUTHORIZATION.md. Do not execute it without explicit approval.
