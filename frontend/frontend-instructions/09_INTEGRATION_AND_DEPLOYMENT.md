# 09 — Browser rehearsal and deployment verification

Verify the approved core flow using the existing backend and fictional demo accounts.

## Implementation

- Run the supported frontend checks and rehearse on phone and desktop widths. In separate sessions, request an ambulance, review a nearby duplicate, run provider fallback, accept, track pickup, switch to the hospital leg, acknowledge readiness and close the incident. Exercise moderation separately.
- Verify scoped reads and events, reconnect, route failure and demo labels. Check keyboard focus, map attribution, status labels, tabular numerals, active-alert color and readable degraded states.
- Prepare the Vercel frontend settings for the Railway HTTPS API and Supabase public configuration. Check the backend's `/ready` path and exact frontend origin for REST and Socket.IO through `APP_ORIGINS`. Use the authorized Supabase redirect settings if the chosen sign-in flow needs them. Deploy only when the owner authorizes it and the required configuration is available.

## Acceptance criteria

- [ ] The full core flow passes in separate local browser sessions. Record the check results and any known limitations.
- [ ] If deployment is authorized and configured, verify hosted HTTPS, sign-in, REST and a scoped Socket.IO update from the Vercel origin. Otherwise record which hosted checks remain pending and what they require.

Follow [the workflow](00_WORKFLOW.md) and stop for review.
