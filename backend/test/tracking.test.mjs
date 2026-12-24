import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { io } from 'socket.io-client';
import { createApp } from '../dist/app.js';
import { savedDemoRoute } from '../dist/demo-routes.js';
import { sampleRoute } from '../dist/tracking.js';

const project = 'https://socket-fixture.example';
const incident = '50000000-0000-4000-8000-000000000001';
const owner = '40000000-0000-4000-8000-000000000001';
const driver = '40000000-0000-4000-8000-000000000002';
const stranger = '40000000-0000-4000-8000-000000000003';
const encode = (data) => Buffer.from(JSON.stringify(data)).toString('base64url');
const token = (id) => `${encode({ alg: 'HS256' })}.${encode({
  sub: id, iss: project + '/auth/v1', aud: 'authenticated', role: 'authenticated',
  exp: Math.floor(Date.now() / 1000) + 3600,
})}.fixture`;

function nextPosition(socket) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.off('incident:update', receive);
      reject(new Error('Position event timed out'));
    }, 6000);
    function receive(event) {
      if (event.kind === 'POSITION') {
        clearTimeout(timeout);
        socket.off('incident:update', receive);
        resolve(event);
      }
    }
    socket.on('incident:update', receive);
  });
}

test('sampling follows the route segments and includes the exact endpoints', () => {
  assert.deepEqual(sampleRoute([[0, 0], [1, 0], [1, 1]], 4), [[0, 0], [0.5, 0], [1, 0], [1, 0.5], [1, 1]]);
});

test('a vehicle can run the seeded pickup again after closing at Demo Hospital without OSRM', () => {
  const pickup = [67.04, 24.88];
  const hospital = [67.049, 24.887];
  const outbound = savedDemoRoute(pickup, hospital);
  const repeatPickup = savedDemoRoute(hospital, pickup);

  assert.equal(repeatPickup.source, 'FIXTURE');
  assert.deepEqual(repeatPickup.points, outbound.points.slice().reverse());
  const frames = sampleRoute(repeatPickup.points);
  assert.deepEqual(frames[0], hospital);
  assert.deepEqual(frames.at(-1), pickup);
});

test('two real sockets receive simulated position updates with scoped reconnect and stop', async (t) => {
  let active = false;
  let position = null;
  let ticks = 0;
  let route = null;
  t.mock.method(globalThis, 'fetch', async (target, options = {}) => {
    const url = new URL(target);
    const path = url.pathname;
    if (url.hostname === 'routing.example') {
      return Response.json({ code: 'NoRoute' });
    }
    if (path === '/auth/v1/user') {
      const [, claim] = options.headers.authorization.split('.');
      return Response.json({ id: JSON.parse(Buffer.from(claim, 'base64url')).sub });
    }
    if (path === '/rest/v1/profiles') {
      return Response.json([{
        id: url.searchParams.get('id').slice(3), role: 'CITIZEN', donor_opt_in: false,
        provider_memberships: [], hospital_memberships: [],
      }]);
    }
    const args = JSON.parse(options.body);
    switch (path) {
      case '/rest/v1/rpc/tracking_snapshot':
        if (args.p_actor === stranger) return Response.json({ code: 'PT403' }, { status: 403 });
        return Response.json({ incidentId: incident, status: 'EN_ROUTE', simulated: true, active, position, route });
      case '/rest/v1/rpc/tracking_context':
        assert.equal(args.p_actor, driver);
        return Response.json({ leg: 'PICKUP', destination: null, start: [67.081, 24.921], finish: [67.04, 24.88] });
      case '/rest/v1/rpc/tracking_start':
        active = true;
        route = args.p_route;
        return Response.json({ id: 'fixture-session', route, step: -1 });
      case '/rest/v1/rpc/tracking_tick':
        ticks++;
        position = { longitude: args.p_longitude, latitude: args.p_latitude, recordedAt: new Date().toISOString() };
        return Response.json({ changed: true, active });
      case '/rest/v1/rpc/tracking_stop':
        active = false;
        return new Response(null, { status: 204 });
      default:
        assert.fail(`Unexpected request ${path}`);
    }
  });

  const { app } = createApp({
    SUPABASE_URL: project, SUPABASE_PUBLISHABLE_KEY: 'fixture-public', SUPABASE_SECRET_KEY: 'fixture-server',
    DEMO_SIMULATION: 'true', OSRM_URL: 'https://routing.example',
  });
  const address = await app.listen({ host: '127.0.0.1', port: 0 });
  const sockets = [];
  t.after(async () => {
    for (const socket of sockets) socket.disconnect();
    await app.close();
  });

  async function connect(id) {
    const socket = io(address, { auth: { token: token(id) }, transports: ['websocket'], forceNew: true, reconnection: false });
    sockets.push(socket);
    await Promise.race([
      once(socket, 'connect'),
      once(socket, 'connect_error').then(([error]) => { throw error; }),
    ]);
    return socket;
  }
  const [citizenSocket, driverSocket, unauthorized] = await Promise.all([connect(owner), connect(driver), connect(stranger)]);
  let leaked = false;
  unauthorized.on('incident:update', () => { leaked = true; });
  const subscribe = (socket) => socket.timeout(4000).emitWithAck('incident:subscribe', incident);
  assert.equal((await subscribe(unauthorized)).ok, false);
  assert.equal((await subscribe(citizenSocket)).ok, true);
  assert.equal((await subscribe(driverSocket)).ok, true);

  const url = `/incidents/${incident}/tracking`;
  const events = [nextPosition(citizenSocket), nextPosition(driverSocket)];
  const start = await app.inject({
    method: 'POST', url: url + '/simulation', headers: { authorization: `Bearer ${token(driver)}` },
  });
  assert.equal(start.statusCode, 200);
  assert.equal(start.json().route.source, 'FIXTURE');
  assert.equal(start.json().route.durationSeconds, null);
  const [citizenEvent, driverEvent] = await Promise.all(events);
  assert.deepEqual(citizenEvent.snapshot.position, driverEvent.snapshot.position);

  citizenSocket.disconnect();
  const reconnect = await connect(owner);
  const snapshot = await app.inject({ url, headers: { authorization: `Bearer ${token(owner)}` } });
  assert.ok(snapshot.json().position.recordedAt);
  assert.equal((await subscribe(reconnect)).ok, true);
  const next = await nextPosition(reconnect);
  assert.notEqual(next.snapshot.position.longitude, citizenEvent.snapshot.position.longitude);

  const stop = await app.inject({
    method: 'DELETE', url: url + '/simulation', headers: { authorization: `Bearer ${token(driver)}` },
  });
  assert.equal(stop.statusCode, 204);
  const stoppedAfter = ticks;
  await new Promise((resolve) => setTimeout(resolve, 2100));
  assert.equal(ticks, stoppedAfter);
  assert.equal(leaked, false);
});
