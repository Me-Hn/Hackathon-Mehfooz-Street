# Frontend progress ledger

Statuses are `PENDING`, `IN_PROGRESS`, `REVIEW`, `BLOCKED` and `APPROVED`.

| Task | Status | Commit | Evidence or blocker |
| --- | --- | --- | --- |
| 01_REPOSITORY_AUDIT_AND_FOUNDATION | REVIEW | — | Typecheck, production build and desktop/mobile keyboard checks passed. |
| 02_DISPATCH_MAP | REVIEW | — | MapLibre with OpenStreetMap, two fictional legs, responsive controls and tile failure handling. |
| 03_AUTH_AND_API | REVIEW | — | Isolated browser sessions, capability checks, denied links, reload and sign-out passed with test Auth. |
| 04_CITIZEN_REPORTING | REVIEW | — | Guest submission, automatic dispatch and private link reopening passed in a mobile browser with a local fixture. |
| 05_DISPATCH_AND_DUPLICATES | REVIEW | — | Provider fallback, acceptance, linking and keeping separate passed. |
| 06_REALTIME_TRACKING_AND_DRIVER | REVIEW | — | Socket updates, stale state, reconnection and driver pickup passed. |
| 07_HOSPITAL_HANDOFF | REVIEW | — | Alert, readiness, destination replacement, route removal and closure passed. |
| 08_MODERATION | REVIEW | — | Flag dismissal with reason and queue refresh passed. |
| 09_INTEGRATION_AND_DEPLOYMENT | REVIEW | — | Local rehearsal, production build and mobile controls passed. Hosted verification pending. |
| 10_DONOR_READINESS | PENDING | — | Optional |
| 11_AMBULANCE_SHOWCASE | PENDING | — | Optional |

The guest reporting follow-up adds a public **Request help** entry and a private tracking link for each report. Typecheck and an isolated Vite production build passed. Headless Edge verified submission at 390 × 844, dispatch startup, reopening in a separate session and rejection of a wrong link key.

## Task 01 — Foundation review

- Added the npm manifest and lockfile, Vite and TypeScript configuration, shadcn/ui configuration, HTML entry point and frontend ignore rules.
- Added the React entry point, dispatch shell, shared CSS tokens, themed Button and class-name utility under `src/`. The shell shows the Karachi time, empty incident queue, response sequence and Simulation Mode dialog.
- Node v22.14.0 and npm 10.9.2. Installed the dependencies with lifecycle scripts disabled. The initial cache-only install lacked Radix Dialog and the registry install succeeded.
- `npm run build` ran `npm run typecheck` and `vite build` successfully with Vite 7.3.8. Available scripts are `dev`, `typecheck`, `build` and `preview`.
- `npm run preview -- --host 127.0.0.1 --port 4186 --strictPort` served the build after the sandbox blocked the first esbuild process. Playwright checked it in headless Edge at 1440 × 900, 390 × 844 and 320 × 640. The panels sat side by side on desktop and stacked on phones. All widths fit without horizontal scroll or page errors.
- At all three sizes, Tab visibly focused the labeled simulation button, Enter opened the dialog with focus on Close, and Escape dismissed it and restored focus to the trigger.
- Vite environment-file loading is disabled and Tailwind scans the TSX sources explicitly. This shell runs locally with an empty simulation queue. The interactive map belongs to Task 02 after owner review.

## Tasks 02–09 — Core implementation

The owner requested continuous implementation across the core tasks without intermediate approval stops. The optional donor and 3D tasks are outside this run.

- **02** — Added MapLibre, `TripMap`, `MapView`, `MobileSheet`, `Preview` and `lib/trip.ts`. The preview uses the seeded Karachi coordinates and synthetic leg geometry. Real OpenStreetMap tiles loaded in desktop Edge. The phone check intentionally blocked tiles to exercise the warning and route overlay. Fixture ETA and road distance remain unknown.
- **03** — Added the Supabase browser client, typed REST helpers, role navigation and session handling in `Workspaces`, `lib/api.ts` and `lib/hooks.ts`. Public process settings are listed in the [frontend guide](../README.md). Only the connected build uses those settings. The unconfigured build opens the public exercise and explains the missing configuration at sign-in.
- **04** — Added `Citizen`, `Controls` and incident links. A dropped report response was replayed using the original key. An independent dispatch retry reused the incident. Browser checks covered denied geolocation, the seeded pickup, no available ambulance, session restoration and denied access to an unrelated case.
- **05** — Added `Dispatcher` and nearby review in `ReviewQueues`. The scenario driver is specific to the backend test fixture. Dispatchers can enter a driver ID manually because the API has no driver directory. Suggestions include separation in metres and creation time. The API does not provide elapsed time between reports.
- **06** — Added `CaseView`, scoped Zustand tracking and Socket.IO in `lib/tracking.ts`. The citizen and assigned driver received simulated coordinates. Offline mode produced a disconnected state and stale age, then the session reconnected and restored its snapshot. Assigned staff can open a case by ID or link.
- **07** — Added `Hospital` and the assigned handoff form. The second session acknowledged an incoming alert and reported readiness. A disposable second hospital exercised destination replacement, denial of the other hospital's inbox, superseded alert handling, unknown route and closure. The previous hospital can refresh to see supersession because the backend sends the new alert to the selected destination.
- **08** — Added a separate moderation queue in `ReviewQueues`. Tested a repeated-report signal, review reason, saved dismissal, fresh queue and sign-out cleanup. SQL checks covered restricted access and continued dispatch eligibility.
- **09** — Updated `App.tsx`, shared styles, npm manifest and lockfile, Vite type declarations and [setup notes](../README.md). Ran `npm run build` with the production scripts including `tsc --noEmit`. Vite warns about the lazy MapLibre bundle (approximately 288 kB gzipped).

### Integration evidence

Used a temporary PowerShell runner based on `backend/test/run-integration.ps1` and the fixture Auth setup from `backend/test/scenario.mjs`. It applied all nine migrations and ran the SQL checks in disposable local PostGIS and PostgREST containers. Fastify returned 200 on `/ready`. Separate Playwright Edge contexts exercised the built application against Fastify REST and Socket.IO with the exact loopback origin in `APP_ORIGINS`. The Auth gateway used fictional accounts. The local tests used saved synthetic geometry.

The final `npm run build` passed. The local Edge preview at 320 × 640, 390 × 900 and 1440 × 900 passed marker visibility, attribution, horizontal fit, leg switching, play and pause, keyboard focus restoration and navigation to the unconfigured workspace and back. The first phone drag check found the handle moved outside the viewport when collapsed. After keeping the handle in view and waiting for dialog focus restoration, both phone widths passed keyboard collapse and drag expansion. No browser runtime errors were recorded.

Hosted Supabase sign-in, a live OSRM route, Vercel deployment and Railway HTTPS readiness, CORS and socket delivery remain unverified. Hosted checks require public project settings, provisioned accounts, an authorized deployment and the exact Vercel origin.

## Execution log template

- Task and status
- Changed files
- Commands run and actual results
- Acceptance evidence
- Contract or configuration notes
- Blockers and limitations
- Owner approval and commit, if available
