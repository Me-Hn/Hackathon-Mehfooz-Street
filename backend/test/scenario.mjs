import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { io } from 'socket.io-client';
import { createApp } from '../dist/app.js';

const dataUrl = new URL(process.env.MEHFOOZ_SCENARIO_DATA_URL);
const testSecret = process.env.MEHFOOZ_SCENARIO_JWT_SECRET;
assert.equal(dataUrl.protocol, 'http:');
assert.equal(dataUrl.hostname, '127.0.0.1');
assert.ok(dataUrl.port && testSecret);

const project = 'https://scenario-fixture.example';
const publishable = 'sb_publishable_scenario_fixture';
const secret = 'sb_secret_scenario_fixture';
const hospital = '30000000-0000-4000-8000-000000000001';
const user = (number) => `40000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
const users = Array.from({ length: 9 }, (_, index) => user(index + 1));
const [owner, neighbor, dispatcherA, dispatcherB, driver, hospitalStaff, moderator, donor, outsider] = users;
const expires = Math.floor(Date.now() / 1000) + 3600;
const base64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const tokens = new Map(users.map((id) => [id, `${base64({ alg: 'HS256' })}.${base64({
  sub: id, iss: project + '/auth/v1', aud: 'authenticated', exp: expires, role: 'authenticated',
})}.scenario`]));
const subjects = new Map([...tokens].map(([id, token]) => [token, id]));
const signingInput = `${base64({ alg: 'HS256' })}.${base64({ role: 'service_role', exp: expires })}`;
const dataToken = `${signingInput}.${createHmac('sha256', testSecret).update(signingInput).digest('base64url')}`;
const nativeFetch = globalThis.fetch;

// Emulate the hosted Auth gateway while exercising real PostgREST and PostgreSQL.
globalThis.fetch = async (target, options) => {
  const url = new URL(target);
  assert.equal(url.origin, project);
  if (url.pathname === '/auth/v1/health') {
    assert.equal(options.headers.apikey, publishable);
    return Response.json({ status: 'ok' });
  }
  if (url.pathname === '/auth/v1/user') {
    assert.equal(options.headers.apikey, publishable);
    const subject = subjects.get(options.headers.authorization.slice('Bearer '.length));
    return subject ? Response.json({ id: subject }) : Response.json({ code: 'invalid_token' }, { status: 401 });
  }
  assert.equal(options.headers.apikey, secret);
  const headers = new Headers(options.headers);
  headers.delete('apikey');
  headers.set('authorization', `Bearer ${dataToken}`);
  const path = url.pathname.slice('/rest/v1'.length);
  const response = await nativeFetch(dataUrl.origin + path + url.search, { ...options, headers });
  if (response.status >= 500) {
    console.error('Local Data API diagnostic', response.status, url.pathname, await response.clone().text());
  }
  return response;
};

const origin = 'https://demo-web.example';
const { app } = createApp({
  SUPABASE_URL: project, SUPABASE_PUBLISHABLE_KEY: publishable, SUPABASE_SECRET_KEY: secret,
  DEMO_SIMULATION: 'true', APP_ORIGINS: origin,
});
const sockets = [];

function event(socket, name, filter = () => true, timeoutMs = 8000) {
  const pending = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.off(name, receive);
      reject(new Error(`Timed out waiting for ${name}`));
    }, timeoutMs);
    function receive(data) {
      if (filter(data)) {
        clearTimeout(timeout);
        socket.off(name, receive);
        resolve(data);
      }
    }
    socket.on(name, receive);
  });
  pending.catch(() => {});
  return pending;
}

async function connect(address, id, browserOrigin = origin) {
  const socket = io(address, {
    auth: { token: tokens.get(id) }, transports: ['websocket'], forceNew: true,
    reconnection: false, autoConnect: false, extraHeaders: { origin: browserOrigin },
  });
  sockets.push(socket);
  await new Promise((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('connect_error', reject);
    socket.connect();
  });
  return socket;
}

function request(id, method, url, payload, key) {
  return app.inject({
    method, url, payload,
    headers: {
      ...(id && { authorization: `Bearer ${tokens.get(id)}` }),
      ...(key && { 'idempotency-key': key }),
    },
  });
}

async function call(id, method, url, status, payload, key) {
  const response = await request(id, method, url, payload, key);
  assert.equal(response.statusCode, status, `${method} ${url} returned ${response.statusCode} ${response.body}`);
  return response.body ? response.json() : null;
}

const pickup = { category: 'MEDICAL', longitude: 67.04, latitude: 24.88, landmark: 'Fictional demo entrance' };
const submit = (id, key, data = pickup) => call(id, 'POST', '/reports', 201, data, key);
const byIncident = (list, id) => list.find((item) => item.incident_id === id);

try {
  const address = await app.listen({ host: '127.0.0.1', port: 0 });
  assert.equal((await call(null, 'GET', '/ready', 200)).status, 'ready');

  const first = await submit(owner, 'first');
  const caseId = first.incidentId;
  const base = `/incidents/${caseId}`;
  const retry = await call(owner, 'POST', '/reports', 200, pickup, 'first');
  assert.equal(retry.reportId, first.reportId);
  assert.equal(retry.status, 'REQUESTED');

  const near = await submit(neighbor, 'near', { ...pickup, longitude: 67.0405 });
  const suggestions = await call(moderator, 'GET', '/duplicate-suggestions', 200);
  const suggestion = suggestions.find((item) => item.source_incident_id === near.incidentId && item.candidate_incident_id === caseId);
  assert.ok(suggestion);
  await call(moderator, 'POST', `/duplicate-suggestions/${suggestion.id}/review`, 200, { decision: 'LINK' });
  assert.equal((await call(neighbor, 'GET', `/reports/${near.reportId}`, 200)).incident_id, caseId);
  await call(neighbor, 'GET', base, 403);
  console.log('Reporting, idempotency and staff duplicate review passed.');

  await call(owner, 'POST', `${base}/dispatch`, 200);
  const offerA = byIncident(await call(dispatcherA, 'GET', '/dispatch/offers', 200), caseId);
  assert.ok(offerA);
  await call(dispatcherA, 'POST', `${base}/offers/${offerA.id}/respond`, 200, { action: 'BUSY' });
  const offerB = byIncident(await call(dispatcherB, 'GET', '/dispatch/offers', 200), caseId);
  assert.ok(offerB);
  await call(dispatcherA, 'POST', `${base}/offers/${offerB.id}/respond`, 403, { action: 'ACCEPT' });
  await call(dispatcherB, 'POST', `${base}/offers/${offerB.id}/respond`, 200, { action: 'ACCEPT', driverId: driver });
  await call(driver, 'POST', `${base}/status`, 200, { status: 'EN_ROUTE' });

  await assert.rejects(connect(address, owner, 'https://blocked-origin.example'));
  const [citizenSocket, driverSocket, unrelatedSocket, hospitalSocket] = await Promise.all([
    connect(address, owner), connect(address, driver), connect(address, outsider), connect(address, hospitalStaff),
  ]);
  let leaked = false;
  unrelatedSocket.on('incident:update', () => { leaked = true; });
  assert.equal((await unrelatedSocket.timeout(5000).emitWithAck('incident:subscribe', caseId)).ok, false);
  assert.equal((await hospitalSocket.timeout(5000).emitWithAck('hospital:subscribe', hospital)).ok, true);
  for (const socket of [citizenSocket, driverSocket]) {
    assert.equal((await socket.timeout(5000).emitWithAck('incident:subscribe', caseId)).ok, true);
  }

  const receivePosition = ({ kind }) => kind === 'POSITION';
  const firstPositions = [event(citizenSocket, 'incident:update', receivePosition), event(driverSocket, 'incident:update', receivePosition)];
  const pickupDone = event(driverSocket, 'incident:update', ({ kind, snapshot }) =>
    kind === 'POSITION' && !snapshot.active, 45000);
  const pickupRoute = await call(driver, 'POST', `${base}/tracking/simulation`, 200);
  assert.equal(pickupRoute.route.source, 'FIXTURE');
  const [a, b] = await Promise.all(firstPositions);
  assert.deepEqual(a.snapshot.position, b.snapshot.position);
  citizenSocket.disconnect();
  const reopened = await connect(address, owner);
  assert.ok((await call(owner, 'GET', `${base}/tracking`, 200)).position?.recordedAt);
  assert.equal((await reopened.timeout(5000).emitWithAck('incident:subscribe', caseId)).ok, true);
  const end = await pickupDone;
  assert.equal(end.snapshot.position.longitude, pickup.longitude);
  assert.equal(leaked, false);
  console.log('Provider fallback, two Socket.IO sessions, reconnect and completed pickup route passed.');

  await call(driver, 'POST', `${base}/status`, 200, { status: 'PICKED_UP' });
  const delivered = event(hospitalSocket, 'hospital:alert', ({ kind }) => kind === 'SENT');
  const handoff = await call(driver, 'POST', `${base}/handoff`, 201,
    { hospitalId: hospital, patientNeedsSummary: 'Fictional demo handoff' }, 'handoff');
  assert.equal((await delivered).alertId, handoff.alertId);
  const inbox = await call(hospitalStaff, 'GET', `/hospitals/${hospital}/alerts`, 200);
  assert.equal(inbox[0].readiness, 'UNKNOWN');
  await call(outsider, 'GET', `/hospitals/${hospital}/alerts`, 403);
  const ack = event(driverSocket, 'incident:handoff', ({ handoff }) => handoff?.readiness === 'READY');
  await call(hospitalStaff, 'POST', `/hospitals/${hospital}/alerts/${handoff.alertId}/acknowledgment`, 200, { readiness: 'READY' });
  assert.equal((await ack).handoff.alertId, handoff.alertId);
  assert.equal((await call(driver, 'POST', `${base}/tracking/simulation`, 200)).routeState, 'AVAILABLE');
  await call(driver, 'DELETE', `${base}/tracking/simulation`, 204);
  await call(driver, 'POST', `${base}/status`, 200, { status: 'ARRIVED' });
  await call(dispatcherB, 'POST', `${base}/status`, 200, { status: 'CLOSED' });
  console.log('Scoped hospital alert, readiness, second route and ambulance release passed.');

  const competition = [];
  for (const key of ['competing-1', 'competing-2']) {
    const report = await submit(owner, key, { ...pickup, category: 'OTHER', longitude: 67.08, latitude: 24.92 });
    await call(owner, 'POST', `/incidents/${report.incidentId}/dispatch`, 200);
    competition.push(report.incidentId);
  }
  const availableOffers = await call(dispatcherB, 'GET', '/dispatch/offers', 200);
  const accepts = await Promise.all(competition.map((id) => {
    const offer = byIncident(availableOffers, id);
    assert.ok(offer);
    return request(dispatcherB, 'POST', `/incidents/${id}/offers/${offer.id}/respond`, { action: 'ACCEPT', driverId: driver });
  }));
  assert.deepEqual(accepts.map(({ statusCode }) => statusCode).sort(), [200, 409]);
  const queue = await call(moderator, 'GET', '/moderation/queue', 200);
  const flag = queue.find(({ incident_id: id }) => competition.includes(id));
  assert.ok(flag);
  await call(moderator, 'POST', `/moderation/flags/${flag.id}/review`, 200, { decision: 'DISMISS', reason: 'Scenario false positive' });
  console.log('Concurrent booking conflict and independent moderation passed.');

  await call(donor, 'PUT', '/donor/profile', 200, { bloodGroup: 'O+', broadArea: 'Central', available: true, consent: true });
  const requestBase = `/hospitals/${hospital}/blood-requests`;
  const details = { bloodGroup: 'O+', broadArea: 'Central', expiresAt: new Date(Date.now() + 3600000).toISOString() };
  const blood = await call(hospitalStaff, 'POST', requestBase, 201, details, 'blood');
  assert.equal(blood.verification, 'SIMULATED');
  const [alert] = await call(donor, 'GET', '/donor/alerts', 200);
  assert.equal(alert.request_id, blood.id);
  await call(outsider, 'GET', '/donor/alerts', 403);
  const response = await call(donor, 'POST', `/donor/alerts/${alert.id}/respond`, 200, { response: 'INTERESTED' });
  assert.equal(response.meaning, 'DEMO_INTEREST_ONLY');
  assert.equal((await call(hospitalStaff, 'GET', requestBase, 200))[0].interested_count, 1);
  await call(donor, 'DELETE', '/donor/profile', 204);
  await call(donor, 'GET', '/donor/alerts', 403);
  assert.equal((await call(hospitalStaff, 'POST', `${requestBase}/${blood.id}/close`, 200)).status, 'CLOSED');
  console.log('Private donor consent, matching, response, withdrawal and request closure passed.');

  const guestKey = randomUUID();
  const guestReport = await app.inject({
    method: 'POST', url: '/reports', headers: { 'idempotency-key': guestKey },
    payload: { category: 'MEDICAL', longitude: 67.03, latitude: 24.87 },
  });
  assert.equal(guestReport.statusCode, 201, guestReport.body);
  const guestCase = '/incidents/' + guestReport.json().incidentId;
  const guestHeaders = { authorization: 'Guest ' + guestKey };
  assert.equal((await app.inject({ url: guestCase })).statusCode, 401);
  assert.equal((await app.inject({ url: guestCase, headers: guestHeaders })).statusCode, 200);
  assert.equal((await app.inject({ method: 'POST', url: guestCase + '/dispatch', headers: guestHeaders })).statusCode, 200);
  const guestTracking = await app.inject({ url: guestCase + '/tracking', headers: guestHeaders });
  assert.equal(guestTracking.statusCode, 200, guestTracking.body);
  assert.equal(guestTracking.json().status, 'SEARCHING');
  console.log('Guest reporting, private case access, dispatch and tracking passed.');
} finally {
  for (const socket of sockets) socket.disconnect();
  await app.close();
  globalThis.fetch = nativeFetch;
}
