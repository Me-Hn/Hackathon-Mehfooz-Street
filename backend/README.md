# Mehfooz backend

Mehfooz is a fictional hackathon demo. Vehicle positions are simulated. OSRM durations are estimates without live traffic. Saved synthetic demo fixtures have unknown ETA.

## Run and verify

Use Node.js 22.14 or later. Local startup reads the repository root `.env`. Configure the Supabase URL, publishable key and secret key together. Existing process settings take precedence. From `backend`, run the following commands.

```sh
npm ci
npm run typecheck
npm test
npm start
```

`GET /health` reports process health. `GET /ready` also checks Supabase Auth and the latest Data API schema. A missing or unavailable upstream returns HTTP 503 from readiness.

Run `./test/run-integration.ps1` in PowerShell to create disposable PostGIS and PostgREST containers, apply the migrations, run the SQL assertions, and exercise the full API and Socket.IO scenario. When using Docker Desktop's Linux context, pass `-Context desktop-linux`. Use `-Docker <path>` when the CLI is outside your path. The scenario verifies the real Data API and database with a test Auth fixture.

## Runtime settings

| Name | Purpose |
| --- | --- |
| `HOST`, `PORT` | Listener. The Docker image binds all interfaces and honors the platform port. |
| `SUPABASE_URL` | HTTPS project origin matching the token issuer. |
| `SUPABASE_PUBLISHABLE_KEY` | Project publishable key for Supabase Auth verification. |
| `SUPABASE_SECRET_KEY` | Server-only secret key for trusted Data API calls. |
| `APP_ORIGINS` | Comma-separated exact browser origins for REST and Socket.IO. |
| `OSRM_URL` | Optional driving router. Outages use spatial ranking and matching offline geometry where available. |
| `DEMO_SIMULATION` | Set to `true` to enable the assigned staff's explicit simulation controls. |
| `DISPATCH_OFFER_SECONDS` | Offer timeout from 5 to 600 seconds. Default 45. |

## REST contract

Except for health and readiness, send `Authorization: Bearer <access-token>`. Client-supplied role and organization fields confer no access. The caller's database-backed profile and membership determine access to each operation.

| Operation | Route | Request or response |
| --- | --- | --- |
| Session capabilities | `GET /auth/me` | Caller ID, profile role, provider and hospital memberships, and donor opt-in. |
| Create emergency report | `POST /reports` | Idempotency key, category, longitude, latitude, landmark, optional notes. Returns report ID, incident ID and `REQUESTED` on creation. |
| Read report and case | `GET /reports/:id`, `GET /incidents/:id` | Caller-owned report or authorized incident. |
| Review nearby reports | `GET /duplicate-suggestions`, `POST /duplicate-suggestions/:id/review` | Staff suggestions. Review with `LINK` or `KEEP_SEPARATE`. |
| Request or recheck dispatch | `POST /incidents/:id/dispatch` | Owner starts or advances an expired pending offer. Outcomes include `AWAITING_PROVIDER` and `NO_AVAILABLE_AMBULANCE`. |
| Respond to offer | `GET /dispatch/offers`, `POST /incidents/:id/offers/:offerId/respond` | Scoped dispatcher inbox. Respond with `ACCEPT`, `DECLINE`, or `BUSY`. Acceptance can include the provider's `driverId`. |
| Advance incident | `POST /incidents/:id/status` | `EN_ROUTE`, `PICKED_UP`, `TO_HOSPITAL`, `ARRIVED`, `CLOSED`, or `CANCELLED` when valid for the caller and current state. |
| Track and simulate | `GET /incidents/:id/tracking`, `POST /incidents/:id/tracking/simulation`, `DELETE /incidents/:id/tracking/simulation` | Read a snapshot, start the appropriate route leg, or stop simulated position updates. |
| Select destination | `POST /incidents/:id/handoff`, `GET /incidents/:id/handoff` | Idempotency key, `hospitalId`, optional `estimatedArrivalAt` and fictional `patientNeedsSummary`. Assigned staff can read acknowledgment state. |
| Hospital inbox | `GET /hospitals/:id/alerts`, `POST /hospitals/:id/alerts/:alertId/acknowledgment` | Selected hospital's alerts. An acknowledgment can include `readiness` of `READY`, `UNKNOWN` or `UNAVAILABLE`. |
| Moderate reports | `GET /moderation/queue`, `POST /moderation/flags/:id/review` | Review a signal with `decision` of `DISMISS`, `INVESTIGATE` or `REVIEWED` and a `reason`. |
| Donor consent | `GET /donor/profile`, `PUT /donor/profile`, `DELETE /donor/profile` | Self-reported `bloodGroup`, `broadArea`, `available`, and explicit `consent: true`. Delete records withdrawal. |
| Private donor alerts | `GET /donor/alerts`, `POST /donor/alerts/:id/respond` | Respond with `INTERESTED` or `DECLINED`. Interest is simulated. |
| Hospital blood request | `GET /hospitals/:id/blood-requests`, `POST /hospitals/:id/blood-requests`, `POST /hospitals/:id/blood-requests/:requestId/close` | Idempotency key, exact requested `bloodGroup`, `broadArea` and `expiresAt`. The inbox shows aggregate interest. |

Send `Idempotency-Key` on report, handoff and blood-request creation. The first successful creation returns 201 and a replay returns 200. Example report JSON and receipt for the first creation follow.

```json
{"category":"MEDICAL","longitude":67.04,"latitude":24.88,"landmark":"Fictional demo entrance"}
```

```json
{"reportId":"<report-id>","incidentId":"<incident-id>","status":"REQUESTED","createdAt":"<timestamp>","replayed":false}
```

Common error responses use `statusCode`, `error`, `code` and `message`. Statuses include 400 for validation, 401 for missing or invalid authentication, 403 for denied scope, 404 for unavailable resources, 409 for state or idempotency conflicts, 429 for moderation throttling, and 503 for unavailable upstream services. Hospital ETA and readiness fields remain null or `UNKNOWN` when unspecified.

## Socket.IO contract

Connect to the API origin with `auth: { token: accessToken }`. On reconnection, refresh the token when needed, fetch the REST snapshot and subscribe again. Incident snapshots identify `SIMULATED`, `STALE` and `NO_POSITION` states. Render timestamps and `routeState` together with the position.

| Direction | Event | Payload |
| --- | --- | --- |
| Client to server | `incident:subscribe` | Incident UUID and acknowledgment callback. Success returns `{ ok: true, snapshot }`. |
| Client to server | `incident:unsubscribe` | Incident UUID. |
| Server to members | `incident:update` | `{ incidentId, kind, snapshot }` with `STATUS`, `ASSIGNMENT`, `POSITION` or `ROUTE`. |
| Server to assigned staff | `incident:handoff` | `{ incidentId, handoff }` with the scoped alert receipt and readiness. |
| Client to server | `hospital:subscribe`, `hospital:unsubscribe` | Hospital UUID. Subscribe uses an acknowledgment callback. |
| Server to hospital members | `hospital:alert` | `{ hospitalId, alertId, kind }` with `SENT` or `ACKNOWLEDGED`. Read the inbox for details. |

## Demo launch checklist

1. Apply the Supabase migrations in order to the authorized development project. Apply the fictional seed and provision demo users and memberships using [the database setup guide](supabase/README.md).
2. Configure the Railway service root as `backend`, use its `Dockerfile`, and set the runtime variables. Use one replica for in-process Socket.IO rooms, simulation timers and moderation limits. Point the HTTP deployment check at `/ready` and confirm HTTPS for the service domain. [Railway Dockerfiles](https://docs.railway.com/builds/dockerfiles), [Railway health checks](https://docs.railway.com/deployments/healthchecks)
3. In the Vite frontend's Vercel project, wire its public API and Supabase settings to the actual Railway HTTPS origin, Supabase URL and publishable key. Set the exact Vercel origin in `APP_ORIGINS`. Configure the Supabase site and redirect URLs for the chosen login flow. [Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite), [Supabase redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)
4. Sign in as the citizen, provider A dispatcher, provider B dispatcher and driver, hospital staff, moderator and a consenting donor. Use fictional pickup pin longitude `67.04`, latitude `24.88` with the seeded demo hospital for the offline route. Walk through a busy provider, confirmed assignment, simulated tracking, hospital acknowledgment and donor inbox. Confirm a second browser session receives only authorized updates.
5. Check platform request limits and logs in the intended environment. Verify hosted Supabase connectivity, HTTPS, browser CORS and both Socket.IO sessions before relying on that deployment. The repository supplies the backend and integration scenario. A frontend project, hosted credentials and deployment approval are needed for hosted verification.
