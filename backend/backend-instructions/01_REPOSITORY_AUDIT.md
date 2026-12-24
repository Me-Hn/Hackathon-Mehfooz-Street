# 01 — Audit the existing boilerplate

## Objective
Deliver and verify this single backend increment without implementing later phases.

## Prerequisites
- Read README.md, 00_WORKFLOW.md and PROGRESS.md.
- Existing backend boilerplate reported prepared; inspect it before modifying.

## Implementation instructions
- Inspect repository instructions, package manager, installed versions, module structure, environment examples, existing Docker files and test scripts.
- Run existing install/build/typecheck/test/health checks as supported. Do not overwrite the boilerplate, force dependency upgrades, or create a new backend.
- Confirm Fastify + TypeScript, Docker, Supabase/PostgreSQL connectivity plan and Socket.IO compatibility. Record only variable names, never secrets.
- Fix only essential baseline issues with approval if significant architecture changes are needed. Add a health endpoint or Docker configuration only if missing; use the existing conventions.

## Acceptance criteria
- [ ] Existing backend starts and health endpoint works; container build and health check attempted.
- [ ] Document actual scripts, tool versions, existing tests, missing configuration, and any blockers. Report commands and actual results.

## Out of scope
No domain schema or business operations.

## Gate
Run relevant tests using the actual repository scripts; record pass/fail/not run. Update PROGRESS.md and stop for owner review. Next: 02_DATABASE.md. Do not execute it without explicit approval.
