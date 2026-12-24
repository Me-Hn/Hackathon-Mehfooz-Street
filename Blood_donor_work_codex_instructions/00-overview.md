# Blood Donor Feature: Overview

## Flow
1. The patient's family creates a blood request: blood group, units, hospital/location, contact number.
2. The request is shown to (a) available donors with the same blood group in the same city and (b) all hospitals.
3. A donor offers to donate, or a hospital says how many units it has.
4. The requester sees the responses and contacts them.
5. The requester marks the request Fulfilled or Cancelled.

## Rules
- Blood groups: A+, A-, B+, B-, AB+, AB-, O+, O-.
- MVP matches the exact blood group only.
- Request status: open -> fulfilled or cancelled. Closed requests accept no responses.
- One response per donor or hospital per request.
- A donor's phone number is visible only to the requester of a request that donor responded to.
- Enforce permissions on the server, not only in the UI.
- Show this line on request and donor screens: "Blood screening and cross-matching must be done by the hospital."

## Out of scope
SMS, push services, maps or distance ranking, chat, blood inventory management, payments, donor eligibility checks, admin panel.

## Progress
- [x] 01 Explore the existing code
- [x] 02 Data model
- [x] 03 Backend
- [x] 04 Screens
- [x] 05 Test and finish

## Notes
- 01: React/Vite/TypeScript frontend, Fastify/TypeScript backend, Supabase Auth and PostgreSQL/PostGIS. Run with `npm start` in `backend` and `npm run dev` in `frontend`; backend `npm test`, frontend `npm run typecheck`/`npm run build`, and the disposable integration scenario cover checks.
- Auth uses Supabase sessions and database profiles. `CITIZEN` and `MODERATOR` are profile roles; dispatcher/driver and hospital access come from memberships. The citizen report API creates an incident through a database RPC; Socket.IO sends authorized incident and hospital updates.
- Existing donor readiness is hospital-led (`donor_profiles`, `blood_requests`, `donor_alerts`). The new family-led flow will reuse donor profiles and hospital memberships, add separate request/response tables, a backend route module, and citizen/donor/hospital UI sections. Existing hospital-led behavior stays intact.
- Baseline verification: backend 15/15 tests passed, frontend typecheck passed, backend `/health` and `/ready` passed on port 3001, and the fictional ambulance rehearsal completed 11/11 steps in the browser. The connected request-to-hospital path was not replayed; disposable PostGIS integration was blocked by an image download network reset.
- 02: `20261224182301_family_blood_requests.sql` adds optional city/phone to existing donor profiles and separate family request/response tables. Donor and hospital responses are unique per request, with hospital contact captured on its response; old hospital-led records and routes are untouched.
- The additive migration ran on Mehfooz Dev. Existing incident count stayed at 6, old blood requests at 0, new tables have RLS, public roles cannot read them or call the RPCs, and backend `/ready` still passed. No new dependency was added.
- 03: `backend/src/family-blood.ts` adds authenticated donor profile, family request, matching/hospital lists, response, owner list and close routes. The database locks requests for response/closure and checks roles, exact group/city, owner and uniqueness.
- A rolled-back Dev database scenario passed matching, wrong group/city/unavailable exclusion, donor and hospital responses, duplicate and closed-request rejection, ownership and donor-phone visibility. Test rows stayed at zero. Backend typecheck and all 16 tests passed.
- 04: Added signed-in requester and donor workspaces plus a hospital blood section, using the existing navigation, forms, actions and refresh pattern. Donors must explicitly consent when saving their profile; the screening disclaimer appears on requester and donor screens.
- The connected Dev UI passed request creation, matching donor offer, hospital units/contact offer, requester view of both contacts, and Fulfilled closure. Mobile-width layout and checkbox alignment were visually checked.
- 05: All five checks passed: the connected UI covered requester/donor/hospital responses, the Dev SQL scenario covered wrong group/city/unavailable exclusions, and the closed request vanished from the donor list and rejected a new response with HTTP 409. A separate connected Dev API run completed ambulance report → dispatch → pickup → hospital alert/acknowledgment → closure; its provider, ambulance and report rows were removed.
- Built: a family-led blood request flow alongside the unchanged hospital-led flow. Demo: sign in as a CITIZEN, open `#blood` to request, use another CITIZEN at `#donate` to offer, and a hospital member at `#hospital` to offer units and a contact number; the requester sees both responses and closes the request.
- Known limits: matching is exact blood group and city, with manual refresh/focus updates; screening and cross-matching stay with the hospital. The three test Auth accounts and one fulfilled fictional blood request remain in Mehfooz Dev for demo because the app's service role has no DELETE grant on the family blood tables; their credentials are local in `/tmp/mehfooz-blood-demo-accounts.json` and are not committed. The disposable Docker PostGIS check remained unavailable after an image download error, but the connected Dev tests above passed.
