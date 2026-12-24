# 03 — Supabase Auth and Fastify API access

Use the approved map shell. Refer to the [backend contract](../../backend/README.md) for authorization and errors.

## Implementation

- Connect the Supabase Auth browser client using the project URL and publishable key from owner-managed configuration. Build sign-in, sign-out and session restoration for demo accounts. Send the current access token to Fastify as a Bearer token.
- Use `GET /auth/me` for capabilities. The profile role distinguishes citizen and moderator. Provider memberships distinguish dispatcher and driver. Hospital memberships scope the hospital console. Show the appropriate views and keep the backend responsible for access checks.
- Add a small typed API client that handles failed requests and empty responses. Handle loading, expired sessions, denied access and upstream unavailability. Clear protected data and subscriptions when a session ends or changes.

## Acceptance criteria

- [ ] Separate authorized demo sessions see the correct navigation and a denied deep link exposes no protected data.
- [ ] Expiry and sign-out clear operational state. Failed API requests show useful feedback. Missing demo credentials or API availability are recorded separately from fixture verification.

Follow [the workflow](00_WORKFLOW.md) and stop for review.
