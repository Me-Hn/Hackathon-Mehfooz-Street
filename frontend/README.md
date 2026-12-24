# Mehfooz frontend

## Run locally

Use Node.js 22.14 or later. Run `npm ci`, then `npm run dev` from this directory. The default view opens the fictional Karachi trip. Select either leg and choose **Play trip** to move the simulated ambulance. You can pause during the trip and replay a completed leg. The preview requires no account.

For a panel rehearsal, run `npm run rehearsal` from this directory and visit [the rehearsal](http://localhost:5174/#rehearsal). It shows the fictional citizen, dispatch and hospital walkthrough without loading local configuration or connecting to the backend. Use **Reset rehearsal** to repeat the scenario. See [the rehearsal and connected test steps](../TEST_FLOW.md).

For local development, use the repository root `.env` with `VITE_API_URL`, `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`. Vite maps the two shared Supabase values to their public names below. Restart Vite after editing the file. The backend also requires `SUPABASE_SECRET_KEY`.

For hosted builds, set the three **public build-time settings** below in Vercel. These take precedence over the local file.

| Setting | Value to supply |
| --- | --- |
| `VITE_API_URL` | Fastify REST and Socket.IO origin |
| `VITE_SUPABASE_URL` | Supabase project origin |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase browser publishable key |

Use HTTPS origins in hosted environments. HTTP loopback is supported for local development. Rebuild after changing these settings. Supply database and service credentials only to the backend.

## Run the core demo

Use separate browser profiles or isolated browser contexts for the citizen, provider A, provider B, driver, receiving hospital and moderator. **Open workspace** uses the account's authorized roles. All positions are simulated. The fictional public preview and authenticated cases are separate.

1. From the citizen workspace, select a map point, enter coordinates or use geolocation. Enter a landmark and request an ambulance. The incident URL reopens the case. Dispatch can be retried on that case.
2. Refresh provider A's offers and mark the offer busy. Refresh provider B's offers and accept. Supply the assigned driver's UUID to enable their case access. **Use scenario driver** selects the driver from the repository's disposable integration fixture for provider B.
3. Open the assigned incident link in the driver's session. Start the pickup trip and simulation. The citizen and staff see the same position updates. The map uses existing OpenStreetMap street tiles and MapLibre. OSRM supplies estimated route times when available.
4. With the seeded pickup at longitude 67.04, latitude 24.88, let the simulator reach pickup before confirming pickup. Select the seeded Demo Hospital or enter a verified hospital ID, then send the handoff. Start the hospital leg. The offline geometry supports the seeded endpoints and has unknown ETA.
5. Hospital staff acknowledge the alert and confirm readiness. Assigned staff can record arrival and close the incident. Use the moderator workspace for nearby duplicate suggestions and suspicious-report review.

The backend has no driver directory, hospital search or assigned-driver inbox. Driver case links and explicit IDs use existing backend authorization. Offer and flag queues support manual refresh. Incident tracking and hospital alerts receive scoped socket events.

## Vercel and Railway

Set the Vercel project root to `frontend`, framework to Vite, build command to `npm run build` and output directory to `dist`. Configure the three public settings before building. Hash routes support bookmarked incident links on static hosting.

Set the exact frontend origin in the backend's `APP_ORIGINS`. Enable `DEMO_SIMULATION` on the fictional demo backend. Check the Railway `/ready` endpoint, sign in from Vercel, and verify REST and socket delivery in separate authorized sessions. See the [backend setup guide](../backend/README.md) and [frontend verification ledger](frontend-instructions/PROGRESS.md).

Run `npm run typecheck` for a standalone TypeScript check, `npm run build` for the production build and `npm run preview` to serve it locally.
