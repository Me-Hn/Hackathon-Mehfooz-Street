import assert from 'node:assert/strict';
import test from 'node:test';
import { createRouting } from '../dist/routing.js';

const candidates = [
  { ambulance_id: 'a', longitude: 67.03, latitude: 24.87, pickup_longitude: 67.04, pickup_latitude: 24.88 },
  { ambulance_id: 'b', longitude: 67.08, latitude: 24.92, pickup_longitude: 67.04, pickup_latitude: 24.88 },
];

test('dispatch ranks OSRM road times and falls back to spatial order on routing failure', async (t) => {
  let response = { code: 'Ok', durations: [[130], [95]] };
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(new URL(url).searchParams.get('destinations'), '2');
    assert.match(url, /table\/v1\/driving\/67[.]03,24[.]87/);
    return Response.json(response);
  });
  const routing = createRouting('https://routing.example');
  assert.deepEqual(await routing.rankAmbulances(candidates), ['b', 'a']);
  response = { code: 'NoTable' };
  assert.deepEqual(await routing.rankAmbulances(candidates), ['a', 'b']);
});
