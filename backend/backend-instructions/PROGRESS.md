# Backend progress ledger
Statuses: PENDING | IN_PROGRESS | REVIEW | BLOCKED | APPROVED.
The owner authorizes moving to each next task.
The owner authorized automatic progression after Task 03. A verified step stays in REVIEW until the owner reviews its implementation.

| Step | Status | Commit | Evidence / blockers |
| --- | --- | --- | --- |
| 01_REPOSITORY_AUDIT | APPROVED | — | Owner authorized Task 02 after review. Local and Docker checks passed. |
| 02_DATABASE | APPROVED | — | Owner authorized Task 03 after review. Local database checks passed. |
| 03_AUTHORIZATION | REVIEW | — | Six Fastify tests, typecheck, both PostgreSQL migrations and authorization SQL checks passed. |
| 04_EMERGENCY_REPORTING | REVIEW | — | Guest submission, private case access, replay and staff authorization checks passed locally. |
| 05_DUPLICATE_REPORTS | REVIEW | — | Local PostGIS suggestion, separate review, linking and access checks passed. |
| 06_DISPATCH | REVIEW | — | Provider fallback, booking conflicts, state history, cancellation and route ranking passed. |
| 07_REALTIME_TRACKING | REVIEW | — | Two Socket.IO sessions, access denial, reconnect, route fallback, durable position and stop passed. |
| 08_HOSPITAL_HANDOFF | REVIEW | — | Scoped inbox, acknowledgment/readiness, destination change, replay and closure checks passed. |
| 09_MODERATION | REVIEW | — | Repeated-report flags, independent dispatch, scoped queue, rate limit and dismissal audit passed. |
| 10_DONOR_READINESS | REVIEW | — | Local consent, private matching, response, withdrawal and expiry checks passed. |
| 11_INTEGRATION_DEPLOYMENT | REVIEW | — | Local scenario and Docker checks passed. Mehfooz Dev schema and hosted Supabase gateway verified. Backend login and deployment pending. |

## 01_REPOSITORY_AUDIT

- **Status** — APPROVED.
- **Starting point** — The backend used an npm v3 lockfile and TypeScript in NodeNext mode. `src` contained a placeholder. The package had no scripts. The workspace had no Docker configuration, test suite, lint script, migrations, or local Git metadata.
- **Tools** — Local Node.js 22.14.0 and npm 10.9.2. Installed Fastify 5.12.10, TypeScript 5.9.3, and `@types/node` 22.20.8. Docker Desktop 4.103.0 with Docker Engine 29.10.2 ran the Linux container.
- **Changed files** — `backend/package.json` defines `build`, `typecheck`, and `start`. `backend/src/server.ts` starts Fastify. `backend/Dockerfile` builds and runs the service on Node.js 22. `backend/.dockerignore` limits the build context to the inputs the image needs. This ledger records the audit.
- **Local install and checks** — `npm ci --offline=false --ignore-scripts --no-audit --no-fund --fetch-retries=0 --fetch-timeout=15000` installed 51 packages after registry access was enabled. `npm run build` and `npm run typecheck` passed. `node dist/server.js`, the command behind `npm start`, served `GET /health` on loopback. The HTTP request returned 200 with `{"status":"ok"}`.
- **Container checks** — `docker build --load --tag mehfooz-backend:audit-dc01ae34 --file Dockerfile .` passed using a temporary context with the required build inputs. `docker run --rm --detach --publish 127.0.0.1::3000 mehfooz-backend:audit-dc01ae34` launched the container. `GET /health` returned 200 with `{"status":"ok"}` through the published port. The test container was stopped and removed.
- **API and configuration** — `GET /health` reports that the HTTP service is running. `HOST` and `PORT` configure the listener. The stack calls for hosted Supabase PostgreSQL with PostGIS and Supabase Auth, using server-side credentials. Fastify exposes the underlying Node.js HTTP server as `app.server`, where Socket.IO can attach. Supabase connectivity and Socket.IO integration remain unverified at this stage.
- **Other checks** — Automated test and lint scripts are absent, so those checks did not run. Local `git status` reported that the workspace is outside a Git repository.
- **Owner verification** — From `backend`, run `npm ci`, `npm run typecheck`, `npm run build`, and `npm start`. With the default listener settings, request `http://127.0.0.1:3000/health` and check for HTTP 200.
- **Approval and commit** — The owner authorized starting Task 02 after review. Commit hash unavailable in this workspace.

## 02_DATABASE

- **Status** — APPROVED.
- **Changed files** — `backend/supabase/migrations/20261224000100_database_baseline.sql` defines the schema, constraints, indexes, and access policies. `backend/supabase/seed.sql` adds the fictional demo fixtures. `backend/supabase/tests/bootstrap.sql` and `backend/supabase/tests/database.sql` support the disposable database checks. `backend/supabase/README.md` documents schema conventions and how to repeat the checks.
- **Schema** — Profiles reference Supabase Auth. The migration adds provider and hospital memberships, ambulances, incidents, reports, assignments, incident status history, latest ambulance positions, and hospital alerts. Validated longitude and latitude generate SRID 4326 geography points. Partial unique indexes enforce one accepted assignment per incident and per vehicle.
- **Access** — Authenticated reads are limited to the caller's profile, memberships, incidents they created and reports they submitted. Sensitive operational tables and writes require trusted backend access. Task 03 will cover object-level access from Fastify.
- **Database checks** — Applied the migration with `psql -X -v ON_ERROR_STOP=1 -f` in an empty, network-isolated `postgis/postgis:16-3.5` container running PostgreSQL 16.9 and PostGIS 3.5.2. The SQL checks passed for invalid foreign keys, mismatched ambulance providers, competing offer acceptances, assignment release, coordinate bounds, an SRID 4326 radius query, idempotent seed reruns, anonymous access denial and authenticated row scoping. The test container was removed.
- **Backend checks** — `npm run build` and `npm run typecheck` passed. `node dist/server.js` returned HTTP 200 for `GET /health`. The package has no npm test or lint script.
- **Verification limits** — The SQL checks use test-only Supabase roles and Auth objects. Applying the migration to a hosted Supabase project remains unverified. The schema expects PostGIS in `extensions`.
- **Approval and commit** — The owner authorized starting Task 03 after review. Commit hash unavailable in this workspace.

## 03_AUTHORIZATION

- **Changed files** — `src/app.ts`, `src/server.ts`, `src/authorization.ts`, `src/auth-error.ts`, `src/supabase.ts`, `package.json`, `test/authorization.test.mjs`, the donor capability migration, `supabase/tests/authorization.sql` and the Supabase README.
- **Contract** — `GET /auth/me` returns the authenticated caller's profile role, memberships and donor capability. Supabase Auth verifies the token; Fastify validates issuer, audience, expiry and subject and reads roles from PostgreSQL. Guards scope dispatcher, hospital staff and incident accesses. Trusted provisioning can grant donor capability to a citizen after consent.
- **Configuration** — `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`. Provisioning steps and role mapping are in the Supabase README.
- **Verification** — `npm test` passed six Fastify tests, including rejected tokens, cross-provider/hospital/incident access and sanitized upstream errors. `npm run typecheck` passed. Both migrations and `database.sql` and `authorization.sql` passed in PostgreSQL 16.9/PostGIS 3.5.2. Ordinary users were denied role and donor writes. Auth and REST fixtures emulate upstream responses, so hosted connectivity remains unverified.
- **Review** — Verified and awaiting owner review. The owner authorized automatic progression.

## 04_EMERGENCY_REPORTING

- **Contract** — Authenticated citizens can `POST /reports` with an `Idempotency-Key` and a numeric pickup pin. Categories are `MEDICAL`, `ROAD_ACCIDENT`, and `OTHER`. `GET /reports/:id` is owner-scoped. `GET /incidents/:id` uses the incident read guard. New incidents start at `REQUESTED`. The initial status history entry is committed with the report and incident. Dispatch status changes belong to Step 06.
- **Changed files** — Reporting routes, trusted Supabase RPC client, emergency reporting migration and Fastify/PostgreSQL tests.
- **Verification** — Build and seven Fastify tests passed under Node's test runner with subprocess isolation disabled for this sandbox. The local PostgreSQL suite passed, including one report, one incident, one audit entry, no assignment, idempotent replay and conflict on key reuse with a different payload.
- **Guest reporting follow-up** — `POST /reports` accepts a guest-generated UUIDv4 idempotency key. The browser retains it in the private link and sends it as `Authorization: Guest <key>` for that case's read, tracking and dispatch start. The server stores its digest. Guest submissions are limited to 30 per minute per direct client IP. Migration `20261224001000_guest_reporting.sql` was applied to Mehfooz Dev. A rolled-back hosted database test verified guest report creation and retry. The hosted browser flow remains unverified.

## 05_DUPLICATE_REPORTS

- **Contract** — PostGIS suggests nearby incidents of the same category within 250 metres and 10 minutes by default. Trusted operators can adjust the singleton `duplicate_settings` row. Each report initially has its own incident. Moderators and dispatchers with a relevant offer can read minimal pending suggestions and choose `LINK` or `KEEP_SEPARATE`. Linking preserves report ownership and timestamps and retires the unassigned source incident.
- **Routes and files** — `GET /duplicate-suggestions` and `POST /duplicate-suggestions/:id/review` use the duplicate review migration and trusted RPCs. The route module is `src/duplicate-review.ts`.
- **Verification** — Typecheck, build and seven Fastify regression tests passed. The local PostGIS tests verified matching and unrelated reports, linked and separate decisions, report retention and unauthorized denial.

## 06_DISPATCH

- **Contract** — A citizen starts or rechecks their incident through `POST /incidents/:id/dispatch`. Provider dispatchers see their own offers through `GET /dispatch/offers` and respond at `POST /incidents/:id/offers/:offerId/respond`. An accepted offer locks the ambulance and records `ASSIGNED` transactionally. The assigned dispatcher or driver advances `POST /incidents/:id/status` through valid transitions. Cancellation and closure release the vehicle.
- **Routing and configuration** — `OSRM_URL` optionally ranks PostGIS-shortlisted ambulances by estimated road time. Spatial order is used if OSRM times are unavailable. `DISPATCH_OFFER_SECONDS` sets the pending offer timeout. An explicit dispatch recheck advances an expired offer.
- **Verification** — Typecheck, build and eight Fastify/routing tests passed. PostgreSQL checks exercised busy-provider fallback, cross-provider denial, competing accepts for one ambulance, accept retries, invalid transition, cancellation release, timeout fallback and no availability.

## 07_REALTIME_TRACKING

- **Contract** — `GET /incidents/:id/tracking` provides the scoped snapshot. `incident:subscribe` returns the current snapshot, and `incident:update` delivers fresh scoped status, assignment, route and position changes. Assigned staff can start and stop simulation at `/incidents/:id/tracking/simulation`.
- **Configuration** — `DEMO_SIMULATION` enables the opt-in simulator, `APP_ORIGINS` restricts browser socket origins, and `OSRM_URL` enables road routing. The saved Karachi demo geometry is labelled `FIXTURE` and has unknown ETA. Valid OSRM responses are estimated without live traffic.
- **Verification** — `npm test` passed ten tests, including two real local Socket.IO sessions, denied unrelated subscription, reconnect, route fallback and stopping. PostgreSQL checks passed for stored positions, stale data, scoped reads and repeated ticks. Public live OSRM fixture requests failed at TLS negotiation. The tested offline geometry is synthetic.

## 08_HOSPITAL_HANDOFF

- **Contract** — Assigned staff can select a destination with an idempotent `POST /incidents/:id/handoff` after pickup. The destination, `TO_HOSPITAL` status, audit entry and alert commit together. Hospital members can read their inbox and acknowledge the alert with optional readiness. A destination change supersedes the previous alert and invalidates the previous route. `ARRIVED` can advance to `CLOSED` and release the ambulance.
- **Events** — `hospital:alert` is scoped to the selected hospital. `incident:handoff` goes only to active assigned staff. Initial ETA and readiness remain unknown when unspecified.
- **Verification** — Ten npm regression tests and the PostgreSQL suite passed. The handoff test covered selected and wrong hospitals, safe replay, acknowledgment without readiness, an unavailable response, rerouting and ambulance release.

## 09_MODERATION

- **Contract** — Three submissions by one reporter in ten minutes create a moderation signal by default. The trusted `moderation_settings` row controls the threshold and window. `GET /moderation/queue` and `POST /moderation/flags/:id/review` require a moderator. Investigating, dismissing and reviewing are audited with a reviewer, timestamp and reason. Moderation applies a per-process 60-request-per-minute limit to each moderator. The urgent report route has a body-size limit and preserves dispatch eligibility when a review signal is recorded.
- **Verification** — The local SQL suite verified flagging, urgent dispatch eligibility, restricted queue, and audited dismissal. The Fastify authorization suite passed role and rate-limit checks.

## 10_DONOR_READINESS

- **Contract** — Citizens explicitly consent at `PUT /donor/profile` and withdraw at `DELETE /donor/profile`. Hospital staff create fictional verified requests under `/hospitals/:id/blood-requests`. Exact requested group and broad area select available, consented donors. Only the donor sees their private alert and can respond. The hospital sees aggregate interest. Expiry and closure prevent new responses.
- **Verification** — Typecheck, build and all eleven npm tests passed. Local PostgreSQL verified required consent, hospital and donor scope, private deduplicated matching, simulated interest, withdrawal, closure and expiry.

## 11_INTEGRATION_DEPLOYMENT

- **Runtime** — Added a readiness probe, configuration validation, browser origin allowlists for REST and Socket.IO, request log sanitization and signal-driven shutdown. The demo runbook uses a single backend replica for in-process socket rooms, simulation and moderation limits.
- **Commands and results** — `npm run typecheck` and `npm test` passed with 13 tests. `test/run-integration.ps1` applied all nine migrations to disposable PostgreSQL 16.9/PostGIS 3.5.2 and passed every SQL suite. The HTTP and Socket.IO scenario passed against PostgREST 12.2.12 with test Auth, including scoped reconnect, hospital readiness, concurrent booking conflict, moderation and donor withdrawal.
- **Container** — Built `mehfooz-backend:integration-fd025b90` locally. The container returned HTTP 200 on `/health` with a custom `PORT`, returned HTTP 503 on `/ready` with upstream configuration absent, and exited with code 0 on SIGTERM. A separate smoke test verified that synthetic authorization and query markers stayed out of the logs.
- **Handover** — `backend/README.md` contains the HTTP and socket contracts, runtime settings, fictional demo steps and Railway/Vercel/Supabase launch checklist.
- **Hosted Supabase** — Created [Mehfooz Dev](https://supabase.com/dashboard/project/odmgrtsgfizbelkkophq) on the Hackathon Free plan. Applied and recorded all nine migrations and seeded two fictional providers, two ambulances and one hospital. Hosted PostgreSQL 17.12 and PostGIS 3.3.7 passed schema checks. All 21 application tables have RLS enabled and zero grant anonymous reads. The hosted Auth health endpoint returned HTTP 200. The anonymous profiles query returned HTTP 401 with PostgreSQL code `42501`. The service role can execute the report RPC, and authenticated clients cannot call that RPC directly.
- **Verification limits** — The repository has no lint script. Live sign-in, Fastify readiness with hosted credentials and the authenticated report smoke test are pending. Railway HTTPS, Vercel frontend wiring and public OSRM availability remain unverified. The local integration targets disposable services, and the offline route geometry is synthetic.
- **Review** — Local verification is complete. Hosted deployment requires project settings, credentials and the owner's deployment approval.

## Execution log template
- Task:
- Status:
- Changed files:
- Commands run and actual results:
- Acceptance criteria evidence:
- Contract/config/migration notes:
- Blockers and limitations:
- Owner approval / commit:
