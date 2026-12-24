# Mehfooz database

The approved hosted development project is [Mehfooz Dev](https://supabase.com/dashboard/project/odmgrtsgfizbelkkophq). Its endpoint is `https://odmgrtsgfizbelkkophq.supabase.co`. The ten migrations through `20261224001000_guest_reporting.sql` and the fictional seed were applied there. A rolled-back hosted database test verified guest report creation and retry. Hosted Auth health and anonymous profile access denial have been verified. Configure the backend runtime and provision a demo user before running the authenticated Fastify smoke test.

Apply the timestamped files in `migrations/` in order on an approved Supabase database. The baseline expects Supabase Auth and creates PostGIS in `extensions` if needed. If PostGIS is already installed in a different schema, the migration stops and rolls back for review. [Supabase PostGIS guide](https://supabase.com/docs/guides/database/extensions/postgis)

Apply `seed.sql` only to an approved demo or development database. The two fictional providers, two ambulances with initial positions, and hospital have stable IDs. Reruns preserve existing rows, including vehicle position and availability.

## Coordinates and assignments

Write named `longitude` and `latitude` columns in decimal degrees. Longitude must be between −180 and 180, and latitude between −90 and 90. The generated `location` is a PostGIS `geography(Point, 4326)` constructed in longitude-first order. Use `extensions.st_dwithin(location, point, radius_in_metres)` for a radius query. [PostGIS radius queries](https://postgis.net/documentation/tips/st-dwithin/)

Incident state and assignment state are separate. Multiple offers can be `PENDING`. Only an `ACCEPTED` assignment occupies an incident and its ambulance. `COMPLETED` and `CANCELLED` release both. Dispatch must later update the assignment, incident, ambulance and status history in one transaction.

## Access and verification

RLS lets authenticated clients read only their own profile, memberships, incidents they created, and reports they submitted. Operational tables and writes use trusted backend access. Organization, hospital and incident permissions for backend operations belong to the authorization step. Keep the Supabase service role server-side. [Supabase row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security)

For the SQL checks, use an empty disposable PostgreSQL database with PostGIS available. Run the following with `psql -X -v ON_ERROR_STOP=1 -f`, in order.

1. `tests/bootstrap.sql` supplies test-only Supabase roles and Auth objects.
2. `migrations/20261224000100_database_baseline.sql` applies the actual schema.
3. `tests/database.sql` runs the assertions, including two seed runs, and rolls back its fixtures.

## Authentication and demo accounts

Apply the donor capability migration after the baseline. Set `SUPABASE_URL` to the HTTPS
project origin that matches the access-token issuer, and provide `SUPABASE_PUBLISHABLE_KEY`
and `SUPABASE_SECRET_KEY` to the backend process. The backend verifies each token through
Supabase Auth and uses the server-only secret key for role and membership reads.
`GET /auth/me` returns the caller's profile role, provider and hospital memberships, and donor
capability. [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys)

In an approved development project, create fictional accounts through the Auth dashboard
or trusted admin provisioning. Copy the Auth user IDs into `profiles.id` and give each
profile a fictional display name. Use `CITIZEN` for ordinary accounts and reserve
`MODERATOR` for trusted staff. Add the dispatcher and driver to
`provider_memberships` with their provider IDs and roles. Add hospital staff to
`hospital_memberships` with the demo hospital ID. A donor is a citizen with
`profiles.donor_opt_in` set by trusted provisioning after consent. Keep credentials
with the demo operator. [Supabase user provisioning](https://supabase.com/docs/reference/javascript/auth-admin-createuser)

Run `npm test` from `backend` for Fastify authorization and route checks. To verify
authorization SQL on its own, run `tests/bootstrap.sql`, apply the first two
migrations, and run `tests/authorization.sql` with error stopping enabled. The
[backend runbook](../README.md) also describes the full disposable integration run.
