import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../dist/app.js';

const project = 'https://family-blood-fixture.example';
const citizen = '40000000-0000-4000-8000-000000000001';
const staff = '40000000-0000-4000-8000-000000000002';
const moderator = '40000000-0000-4000-8000-000000000003';
const hospital = '30000000-0000-4000-8000-000000000001';
const requestId = '50000000-0000-4000-8000-000000000001';
const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const token = (id) => `${encode({ alg: 'HS256' })}.${encode({
  sub: id, iss: project + '/auth/v1', aud: 'authenticated', role: 'authenticated',
  exp: Math.floor(Date.now() / 1000) + 3600,
})}.fixture`;

test('family blood routes validate input and pass the authenticated actor to scoped RPCs', async (t) => {
  const calls = [];
  let created = false;
  t.mock.method(globalThis, 'fetch', async (target, options) => {
    const path = new URL(target).pathname;
    if (path === '/auth/v1/user') {
      const [, claims] = options.headers.authorization.split('.');
      return Response.json({ id: JSON.parse(Buffer.from(claims, 'base64url')).sub });
    }
    if (path === '/rest/v1/profiles') {
      const id = new URL(target).searchParams.get('id').slice(3);
      return Response.json([{
        id, role: id === moderator ? 'MODERATOR' : 'CITIZEN', donor_opt_in: id === citizen,
        provider_memberships: [], hospital_memberships: id === staff ? [{ hospital_id: hospital }] : [],
      }]);
    }
    assert.ok(path.startsWith('/rest/v1/rpc/'), path);
    const name = path.split('/').at(-1);
    const args = JSON.parse(options.body);
    calls.push({ name, args });
    switch (name) {
      case 'family_donor_get': return Response.json(null);
      case 'family_donor_upsert': return Response.json({ bloodGroup: args.p_group, city: args.p_city });
      case 'family_blood_request_create': {
        const replayed = created;
        created = true;
        return Response.json({ id: requestId, replayed });
      }
      case 'family_blood_requests_owned': return Response.json([]);
      case 'family_blood_requests_matching': return Response.json([]);
      case 'family_blood_requests_hospital': return Response.json([]);
      case 'family_blood_respond_donor': return Response.json({ unitsOffered: 1 });
      case 'family_blood_respond_hospital': return Response.json({ unitsOffered: args.p_units });
      case 'family_blood_request_close': return Response.json({ id: requestId, status: args.p_status });
      default: assert.fail(`Unexpected RPC ${name}`);
    }
  });

  const { app } = createApp({
    SUPABASE_URL: project, SUPABASE_PUBLISHABLE_KEY: 'fixture-public', SUPABASE_SECRET_KEY: 'fixture-secret',
  });
  t.after(() => app.close());
  const send = (id, method, url, payload, key) => app.inject({
    method, url, payload,
    headers: { authorization: `Bearer ${token(id)}`, ...(key && { 'idempotency-key': key }) },
  });
  const body = {
    bloodGroup: 'O+', units: 2, hospitalLocation: 'Demo Hospital', city: 'Karachi',
    contactPhone: '+923005555555',
  };

  assert.equal((await send(citizen, 'POST', '/blood/requests', body)).statusCode, 400);
  assert.equal((await send(citizen, 'POST', '/blood/requests', { ...body, bloodGroup: 'X+' }, 'key')).statusCode, 400);
  assert.equal((await send(citizen, 'POST', '/blood/requests', { ...body, units: 0 }, 'key')).statusCode, 400);
  assert.equal((await send(citizen, 'POST', '/blood/requests', { ...body, hospitalLocation: '  ' }, 'key')).statusCode, 400);
  assert.equal((await send(citizen, 'POST', '/blood/requests', { ...body, contactPhone: 'bad' }, 'key')).statusCode, 400);
  assert.equal((await send(moderator, 'POST', '/blood/requests', body, 'key')).statusCode, 403);
  assert.equal(calls.length, 0);

  const first = await send(citizen, 'POST', '/blood/requests', body, 'key');
  const replay = await send(citizen, 'POST', '/blood/requests', body, 'key');
  assert.equal(first.statusCode, 201);
  assert.equal(replay.statusCode, 200);
  assert.deepEqual(calls[0], { name: 'family_blood_request_create', args: {
    p_actor: citizen, p_key: 'key', p_group: 'O+', p_units: 2,
    p_hospital_location: 'Demo Hospital', p_city: 'KARACHI', p_contact_phone: '+923005555555',
  } });

  assert.equal((await send(citizen, 'PUT', '/blood/donor-profile', {
    bloodGroup: 'O+', city: 'Karachi', available: true,
  })).statusCode, 400);
  assert.equal((await send(citizen, 'PUT', '/blood/donor-profile', {
    bloodGroup: 'O+', city: 'Karachi', phone: '+923001111111', available: true,
  })).statusCode, 400);
  assert.equal((await send(citizen, 'PUT', '/blood/donor-profile', {
    bloodGroup: 'O+', city: 'Karachi', phone: '+923001111111', available: true, consent: true,
  })).statusCode, 200);
  assert.equal((await send(citizen, 'GET', '/blood/donor-profile')).statusCode, 200);
  assert.equal((await send(citizen, 'GET', '/blood/requests/mine')).statusCode, 200);
  assert.equal((await send(citizen, 'GET', '/blood/requests/matching')).statusCode, 200);
  assert.equal((await send(staff, 'GET', `/hospitals/${hospital}/family-blood-requests`)).statusCode, 200);
  assert.equal((await send(citizen, 'GET', `/hospitals/${hospital}/family-blood-requests`)).statusCode, 403);
  assert.equal((await send(citizen, 'POST', `/blood/requests/${requestId}/donor-response`)).statusCode, 200);
  assert.equal((await send(citizen, 'POST', `/hospitals/${hospital}/family-blood-requests/${requestId}/responses`, {
    units: 1, contactPhone: '03001111111',
  })).statusCode, 403);
  assert.equal((await send(staff, 'POST', `/hospitals/${hospital}/family-blood-requests/${requestId}/responses`, {
    units: 0, contactPhone: '03001111111',
  })).statusCode, 400);
  assert.equal((await send(staff, 'POST', `/hospitals/${hospital}/family-blood-requests/${requestId}/responses`, {
    units: 3, contactPhone: '03001111111',
  })).statusCode, 200);
  assert.equal((await send(citizen, 'POST', `/blood/requests/${requestId}/close`, { status: 'OPEN' })).statusCode, 400);
  assert.equal((await send(citizen, 'POST', `/blood/requests/${requestId}/close`, { status: 'FULFILLED' })).statusCode, 200);
  assert.ok(calls.some(({ name, args }) => name === 'family_blood_respond_hospital'
    && args.p_actor === staff && args.p_hospital === hospital && args.p_units === 3));
  assert.ok(calls.some(({ name, args }) => name === 'family_blood_request_close'
    && args.p_actor === citizen && args.p_status === 'FULFILLED'));
});
