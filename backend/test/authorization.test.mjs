import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../dist/app.js';
import { requireHospitalStaff, requireProviderDispatcher } from '../dist/authorization.js';

const project = 'https://mehfooz-fixture.example';
const env = {
  SUPABASE_URL: project,
  SUPABASE_PUBLISHABLE_KEY: 'fixture-publishable-key',
  SUPABASE_SECRET_KEY: 'fixture-secret-key',
};
const owner = '40000000-0000-4000-8000-000000000001';
const dispatcher = '40000000-0000-4000-8000-000000000002';
const driver = '40000000-0000-4000-8000-000000000003';
const otherDriver = '40000000-0000-4000-8000-000000000004';
const hospitalStaff = '40000000-0000-4000-8000-000000000005';
const unprovisioned = '40000000-0000-4000-8000-000000000006';
const moderator = '40000000-0000-4000-8000-000000000007';
const providerA = '10000000-0000-4000-8000-000000000001';
const providerB = '10000000-0000-4000-8000-000000000002';
const hospitalA = '30000000-0000-4000-8000-000000000001';
const hospitalB = '30000000-0000-4000-8000-000000000002';
const incident = '50000000-0000-4000-8000-000000000001';
const unrelated = '50000000-0000-4000-8000-000000000002';
const pendingOffer = '50000000-0000-4000-8000-000000000003';

function profile(id, fields = {}) {
  return { id, role: 'CITIZEN', donor_opt_in: false, provider_memberships: [], hospital_memberships: [], ...fields };
}

const profiles = new Map([
  [owner, profile(owner, { donor_opt_in: true })],
  [dispatcher, profile(dispatcher, { provider_memberships: [{ provider_id: providerA, role: 'DISPATCHER' }] })],
  [driver, profile(driver, { provider_memberships: [{ provider_id: providerA, role: 'DRIVER' }] })],
  [otherDriver, profile(otherDriver, { provider_memberships: [{ provider_id: providerA, role: 'DRIVER' }] })],
  [hospitalStaff, profile(hospitalStaff, { hospital_memberships: [{ hospital_id: hospitalA }] })],
  [moderator, profile(moderator, { role: 'MODERATOR' })],
]);

const expires = Math.floor(Date.now() / 1000) + 3600;
const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

function token(id, overrides = {}, signature = 'fixture-signature') {
  const body = {
    sub: id,
    iss: project + '/auth/v1',
    aud: 'authenticated',
    exp: expires,
    role: 'authenticated',
    user_metadata: { role: 'MODERATOR', provider_id: providerB },
    ...overrides,
  };
  return `${encode({ alg: 'HS256' })}.${encode(body)}.${signature}`;
}

function fixture(t, authStatus = 200) {
  const validTokens = new Map([...profiles.keys(), unprovisioned].map((id) => [token(id), id]));
  const upstream = t.mock.method(globalThis, 'fetch', async (url, options) => {
    const { origin, pathname, searchParams } = new URL(url);
    assert.equal(origin, project);
    assert.equal(options.redirect, 'error');
    const { headers } = options;
    if (pathname === '/auth/v1/user') {
      assert.equal(headers.apikey, env.SUPABASE_PUBLISHABLE_KEY);
      const id = validTokens.get(headers.authorization?.slice('Bearer '.length));
      if (!id || authStatus !== 200) {
        return Response.json({ message: 'Internal upstream detail' }, { status: id ? authStatus : 401 });
      }
      return Response.json({ id, user_metadata: { role: 'MODERATOR' }, email: 'fictional@example.invalid' });
    }

    if (pathname === '/rest/v1/rpc/moderation_queue') {
      assert.equal(headers.apikey, env.SUPABASE_SECRET_KEY);
      assert.equal(headers.authorization, undefined);
      assert.deepEqual(JSON.parse(options.body), { p_actor: moderator });
      return Response.json([]);
    }
    assert.deepEqual(headers, { apikey: env.SUPABASE_SECRET_KEY });
    if (pathname === '/rest/v1/profiles') {
      assert.equal(searchParams.get('select'),
        'id,role,donor_opt_in,provider_memberships(provider_id,role),hospital_memberships(hospital_id)');
      const row = profiles.get(searchParams.get('id')?.slice('eq.'.length));
      return Response.json(row ? [row] : []);
    }
    if (pathname === '/rest/v1/incidents') {
      const match = searchParams.get('id') === `eq.${incident}` && searchParams.get('created_by') === `eq.${owner}`;
      return Response.json(match ? [{ id: incident }] : []);
    }
    if (pathname === '/rest/v1/assignments') {
      assert.equal(searchParams.get('status'), 'eq.ACCEPTED');
      const providers = new Map([[incident, providerA], [unrelated, providerB]]);
      const provider = providers.get(searchParams.get('incident_id')?.slice('eq.'.length));
      return Response.json(provider ? [{ provider_id: provider, driver_id: driver }] : []);
    }
    assert.fail(`Unexpected request ${pathname}`);
  });

  const { app, authorization } = createApp(env);
  const options = { onRequest: authorization.authenticate };
  app.post('/test/providers/:id', options, async (request) => {
    requireProviderDispatcher(request, request.params.id);
    return { allowed: true };
  });
  app.get('/test/hospitals/:id', options, async (request) => {
    requireHospitalStaff(request, request.params.id);
    return { allowed: true };
  });
  app.get('/test/incidents/:id', options, async (request) => {
    await authorization.requireIncidentRead(request, request.params.id);
    return { allowed: true };
  });
  t.after(() => app.close());

  function get(url, id) {
    return app.inject({ url, headers: { authorization: `Bearer ${token(id)}` } });
  }
  return { app, get, upstream };
}

test('health is public and missing Supabase configuration fails closed', async (t) => {
  const { app } = createApp({});
  t.after(() => app.close());
  assert.equal((await app.inject('/health')).statusCode, 200);
  assert.equal((await app.inject('/auth/me')).statusCode, 401);
  const response = await app.inject({ url: '/auth/me', headers: { authorization: `Bearer ${token(owner)}` } });
  assert.equal(response.statusCode, 503);
  assert.equal(response.json().code, 'AUTH_UNAVAILABLE');
});

test('verified sessions expose only database-backed access and donor opt-in', async (t) => {
  const { get } = fixture(t);
  const response = await get('/auth/me?role=MODERATOR', owner);
  assert.equal(response.statusCode, 200);
  assert.equal(response.headers['cache-control'], 'no-store');
  assert.deepEqual(response.json(), { id: owner, role: 'CITIZEN', donor: true, providers: [], hospitals: [] });
  assert.equal((await get('/auth/me', moderator)).json().role, 'MODERATOR');
  assert.equal((await get('/auth/me', moderator)).json().donor, false);
  assert.equal((await get('/auth/me', unprovisioned)).statusCode, 403);
});

test('missing, malformed, expired, wrong-project, wrong-audience and forged tokens receive 401', async (t) => {
  const { app, upstream } = fixture(t);
  const locallyRejected = [
    undefined, 'Bearer rejected', `Basic ${token(owner)}`, `Bearer ${token(owner, { exp: 1 })}`,
    `Bearer ${token(owner, { exp: undefined })}`, `Bearer ${token(owner, { iss: 'https://other.example/auth/v1' })}`,
    `Bearer ${token(owner, { aud: 'other' })}`, `Bearer ${token(owner, { is_anonymous: true })}`,
  ];
  for (const authorization of locallyRejected) {
    const response = await app.inject({ url: '/auth/me', headers: authorization ? { authorization } : {} });
    assert.equal(response.statusCode, 401);
    assert.equal(response.json().code, 'UNAUTHORIZED');
    assert.equal(response.headers['www-authenticate'], 'Bearer');
  }
  assert.equal(upstream.mock.callCount(), 0);

  const forged = await app.inject({
    url: '/auth/me',
    headers: { authorization: `Bearer ${token(owner, {}, 'different-signature')}` },
  });
  assert.equal(forged.statusCode, 401);
  assert.equal(upstream.mock.callCount(), 1);
  assert.doesNotMatch(forged.body, /upstream detail/);
});

test('provider and hospital access are scoped to the assigned membership and role', async (t) => {
  const { app, get } = fixture(t);
  function provider(id, user) {
    return app.inject({ method: 'POST', url: `/test/providers/${id}`,
      headers: { authorization: `Bearer ${token(user)}` },
      payload: { provider_id: providerB, role: 'DISPATCHER' } });
  }
  assert.equal((await provider(providerA, dispatcher)).statusCode, 200);
  assert.equal((await provider(providerB, dispatcher)).statusCode, 403);
  assert.equal((await provider(providerA, driver)).statusCode, 403);
  assert.equal((await provider(providerA, owner)).statusCode, 403);
  assert.equal((await get(`/test/hospitals/${hospitalA}`, hospitalStaff)).statusCode, 200);
  assert.equal((await get(`/test/hospitals/${hospitalB}`, hospitalStaff)).statusCode, 403);
  assert.equal((await get(`/test/hospitals/${hospitalA}`, dispatcher)).statusCode, 403);
});

test('incident reads require ownership, assigned provider dispatcher, or the assigned driver', async (t) => {
  const { get } = fixture(t);
  for (const id of [owner, dispatcher, driver]) {
    assert.equal((await get(`/test/incidents/${incident}`, id)).statusCode, 200);
  }
  for (const [resource, id] of [
    [incident, otherDriver], [incident, hospitalStaff], [unrelated, owner],
    [unrelated, dispatcher], [pendingOffer, dispatcher], ['invalid-id', driver],
  ]) {
    assert.equal((await get(`/test/incidents/${resource}`, id)).statusCode, 403);
  }
});

test('an upstream outage fails closed with a sanitized 503 response', async (t) => {
  const { get } = fixture(t, 500);
  const response = await get('/auth/me', owner);
  assert.equal(response.statusCode, 503);
  assert.equal(response.json().code, 'AUTH_UNAVAILABLE');
  assert.doesNotMatch(response.body, /upstream detail|fixture-secret-key/);
});

test('moderation requires the database-backed role and rate limits only its queue', async (t) => {
  const now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const { get } = fixture(t);
  assert.equal((await get('/moderation/queue', owner)).statusCode, 403);
  for (let request = 0; request < 60; request++) {
    assert.equal((await get('/moderation/queue', moderator)).statusCode, 200);
  }
  const limited = await get('/moderation/queue', moderator);
  assert.equal(limited.statusCode, 429);
  assert.ok(Number(limited.headers['retry-after']) > 0);
  assert.equal((await get('/auth/me', moderator)).statusCode, 200);
});
