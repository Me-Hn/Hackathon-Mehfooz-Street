# Mehfooz frontend implementation instructions

This is the task-by-task work plan for the Mehfooz web app. Start with [the workflow](00_WORKFLOW.md), [the progress ledger](PROGRESS.md), and the selected task. Work on one task per review.

Use the [project tech stack](../../Mehfooz_Tech_Stack.md) and the [frontend design skill](../../.agents/skills/frontend-design/SKILL.md). Verify API routes, payloads and event scopes against the [backend contract](../../backend/README.md), the route handlers and the [integration scenario](../../backend/test/scenario.mjs).

## Core demo tasks

| Task | Outcome |
| --- | --- |
| [01_REPOSITORY_AUDIT_AND_FOUNDATION](01_REPOSITORY_AUDIT_AND_FOUNDATION.md) | A verified React, Vite and TypeScript baseline |
| [02_DISPATCH_MAP](02_DISPATCH_MAP.md) | A responsive Karachi dispatch canvas with fictional data |
| [03_AUTH_AND_API](03_AUTH_AND_API.md) | Supabase sign-in, API access and role-aware navigation |
| [04_CITIZEN_REPORTING](04_CITIZEN_REPORTING.md) | Pickup selection, report submission and dispatch request |
| [05_DISPATCH_AND_DUPLICATES](05_DISPATCH_AND_DUPLICATES.md) | Scoped offers, provider fallback and duplicate review |
| [06_REALTIME_TRACKING_AND_DRIVER](06_REALTIME_TRACKING_AND_DRIVER.md) | Live tracking, reconnect and assigned driver actions |
| [07_HOSPITAL_HANDOFF](07_HOSPITAL_HANDOFF.md) | Destination selection and hospital readiness |
| [08_MODERATION](08_MODERATION.md) | A scoped suspicious-report review queue |
| [09_INTEGRATION_AND_DEPLOYMENT](09_INTEGRATION_AND_DEPLOYMENT.md) | Browser rehearsal and authorized deployment verification |

## Optional follow-ups

- [10_DONOR_READINESS](10_DONOR_READINESS.md) covers the existing backend's opt-in donor flow if the owner includes it in the demo.
- [11_AMBULANCE_SHOWCASE](11_AMBULANCE_SHOWCASE.md) covers the isolated 3D ambulance showcase.

The core walkthrough uses fictional data and shows simulation status throughout.
