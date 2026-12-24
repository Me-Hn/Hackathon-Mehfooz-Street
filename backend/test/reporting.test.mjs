import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import { io } from 'socket.io-client';
import { createApp } from '../dist/app.js';

const project = 'https://report-fixture.example';
const reporter = '40000000-0000-4000-8000-000000000001';
const otherReporter = '40000000-0000-4000-8000-000000000002';
const report = '50000000-0000-4000-8000-000000000001';
const incident = '50000000-0000-4000-8000-000000000002';
const pickup = { category: 'MEDICAL', longitude: 67.031, latitude: 24.871, landmark: 'Demo gate' };
const encode = (data) => Buffer.from(JSON.stringify(data)).toString('base64url');

function token(id) {
  return `${encode({ alg: 'HS256' })}.${encode({
    sub: id, iss: project + '/auth/v1', aud: 'authenticated', role: 'authenticated',
    exp: Math.floor(Date.now() / 1000) + 3600,
  })}.fixture`;
}

test('report endpoints validate inputs, retain caller ownership and return a pending receipt', async (t) => {
  let attempts = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const { pathname, searchParams } = new URL(url);
    if (pathname === '/auth/v1/user') {
      const [, claims] = options.headers.authorization.split('.');
      return Response.json({ id: JSON.parse(Buffer.from(claims, 'base64url')).sub });
    }
    if (pathname === '/rest/v1/profiles') {
      return Response.json([{
        id: searchParams.get('id').slice(3), role: 'CITIZEN', donor_opt_in: false,
        provider_memberships: [], hospital_memberships: [],
      }]);
    }
    if (pathname === '/rest/v1/rpc/create_emergency_report') {
      const args = JSON.parse(options.body);
      assert.equal(args.p_reporter, reporter);
      assert.equal(args.p_key, 'demo-key');
      assert.equal(args.p_landmark, pickup.landmark);
      return Response.json({ reportId: report, incidentId: incident, status: 'REQUESTED', replayed: attempts++ > 0 });
    }
    if (pathname === '/rest/v1/reports') {
      const owned = searchParams.get('reported_by') === `eq.${reporter}`;
      return Response.json(owned ? [{ id: report, incident_id: incident }] : []);
    }
    if (pathname === '/rest/v1/incidents') {
      const owner = searchParams.get('created_by');
      return Response.json(owner === `eq.${otherReporter}` ? [] : [{ id: incident, status: 'REQUESTED' }]);
    }
    assert.fail(`Unexpected request ${pathname}`);
  });

  const { app } = createApp({
    SUPABASE_URL: project, SUPABASE_PUBLISHABLE_KEY: 'fixture-public', SUPABASE_SECRET_KEY: 'fixture-server',
  });
  t.after(() => app.close());
  const headers = { authorization: `Bearer ${token(reporter)}`, 'idempotency-key': 'demo-key' };
  const submit = (payload, requestHeaders = headers) =>
    app.inject({ method: 'POST', url: '/reports', payload, headers: requestHeaders });

  assert.equal((await submit(pickup, {})).statusCode, 400);
  assert.equal((await submit(pickup, { authorization: headers.authorization })).statusCode, 400);
  assert.equal((await submit({ ...pickup, latitude: 91 })).statusCode, 400);
  assert.equal((await submit({ ...pickup, longitude: null })).statusCode, 400);
  assert.equal((await submit({ ...pickup, category: 'UNKNOWN' })).statusCode, 400);
  assert.equal((await submit({ ...pickup, landmark: '  ' })).statusCode, 400);
  assert.equal(attempts, 0);

  const first = await submit({ ...pickup, reporterId: otherReporter });
  const repeat = await submit(pickup);
  assert.equal(first.statusCode, 201);
  assert.equal(repeat.statusCode, 200);
  assert.deepEqual(first.json(), { reportId: report, incidentId: incident, status: 'REQUESTED', replayed: false });
  assert.equal(repeat.json().incidentId, first.json().incidentId);

  const get = (url, id) => app.inject({ url, headers: { authorization: `Bearer ${token(id)}` } });
  assert.equal((await get(`/reports/${report}`, reporter)).statusCode, 200);
  assert.equal((await get(`/reports/${report}`, otherReporter)).statusCode, 404);
  assert.equal((await get(`/incidents/${incident}`, reporter)).json().status, 'REQUESTED');
  assert.equal((await get(`/incidents/${incident}`, otherReporter)).statusCode, 403);
});

test('guests can report, retry and track only their own incident without an account', { timeout: 10000 }, async (t) => {
  const key = randomUUID();
  const hash = createHash('sha256').update(key).digest('hex');
  let reports = 0;
  t.mock.method(globalThis, 'fetch', async (target, options) => {
    const { pathname, searchParams } = new URL(target);
    if (pathname === '/rest/v1/incidents') {
      const owned = searchParams.get('id') === `eq.${incident}` && searchParams.get('guest_key_hash') === `eq.${hash}`;
      return Response.json(!searchParams.has('guest_key_hash') || owned
        ? [{ id: incident, status: 'REQUESTED' }] : []);
    }
    const args = JSON.parse(options.body);
    if (pathname === '/rest/v1/rpc/create_emergency_report') {
      assert.equal(args.p_reporter, null);
      assert.equal(args.p_key, hash);
      assert.equal(args.p_landmark, '');
      return Response.json({ reportId: report, incidentId: incident, replayed: reports++ > 0 });
    }
    assert.equal(args.p_actor, null);
    assert.equal(args.p_incident, incident);
    if (pathname === '/rest/v1/rpc/dispatch_candidates') return Response.json([]);
    if (pathname === '/rest/v1/rpc/dispatch_step') return Response.json({ outcome: 'AWAITING_PROVIDER' });
    if (pathname === '/rest/v1/rpc/tracking_snapshot') return Response.json({ incidentId: incident, status: 'REQUESTED' });
    assert.fail(`Unexpected request ${pathname}`);
  });

  const { app } = createApp({
    SUPABASE_URL: project, SUPABASE_PUBLISHABLE_KEY: 'fixture-public', SUPABASE_SECRET_KEY: 'fixture-server',
  });
  const address = await app.listen({ host: '127.0.0.1', port: 0 });
  const socket = io(address, { auth: { guest: key }, transports: ['websocket'], reconnection: false });
  t.after(async () => {
    socket.disconnect();
    await app.close();
  });
  const base = `/incidents/${incident}`;
  const { landmark, ...payload } = pickup;
  const submit = (headers) => app.inject({ method: 'POST', url: '/reports', payload, headers });
  assert.equal((await submit({ 'idempotency-key': 'not-a-private-key' })).statusCode, 400);
  assert.equal((await submit({ 'idempotency-key': key, authorization: 'Bearer invalid' })).statusCode, 401);
  const first = await submit({ 'idempotency-key': key });
  assert.equal(first.statusCode, 201);
  assert.equal(first.json().incidentId, incident);
  assert.equal((await submit({ 'idempotency-key': key })).statusCode, 200);

  const request = (url, authorization, method = 'GET') =>
    app.inject({ url, headers: authorization ? { authorization } : {}, method });
  assert.equal((await request(base)).statusCode, 401);
  assert.equal((await request(base, `Guest ${randomUUID()}`)).statusCode, 403);
  assert.equal((await request(`/incidents/${report}`, `Guest ${key}`)).statusCode, 403);
  const status = await request(base, `Guest ${key}`);
  assert.equal(status.statusCode, 200);
  assert.equal(status.headers['cache-control'], 'no-store');
  assert.equal((await request(base + '/tracking', `Guest ${key}`)).statusCode, 200);
  assert.equal((await request(base + '/status', `Guest ${key}`, 'POST')).statusCode, 401);
  assert.equal((await request('/auth/me', `Guest ${key}`)).statusCode, 401);

  if (!socket.connected) await once(socket, 'connect');
  assert.equal((await socket.timeout(2000).emitWithAck('incident:subscribe', report)).ok, false);
  assert.equal((await socket.timeout(2000).emitWithAck('hospital:subscribe', incident)).ok, false);
  assert.equal((await socket.timeout(2000).emitWithAck('incident:subscribe', incident)).ok, true);
  const update = once(socket, 'incident:update');
  assert.equal((await request(base + '/dispatch', `Guest ${key}`, 'POST')).statusCode, 200);
  assert.equal((await update)[0].incidentId, incident);
});
