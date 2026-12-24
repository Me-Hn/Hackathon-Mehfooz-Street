import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../dist/app.js';
import { allowedOrigins, listenerSettings } from '../dist/config.js';

test('listener settings validate configuration without echoing key values', () => {
  assert.deepEqual(listenerSettings({ PORT: '3013', HOST: '0.0.0.0' }), { port: 3013, host: '0.0.0.0' });
  assert.throws(() => listenerSettings({ PORT: '-1' }), /HOST and PORT/);
  assert.throws(() => listenerSettings({ SUPABASE_SECRET_KEY: 'fixture-key' }), {
    message: 'Supply the HTTPS SUPABASE_URL, SUPABASE_SECRET_KEY and SUPABASE_PUBLISHABLE_KEY together.',
  });
  assert.throws(() => allowedOrigins({ APP_ORIGINS: '*' }), /exact HTTP or HTTPS origins/);
});

test('browser preflight only allows configured origins and readiness fails closed', async (t) => {
  const appOrigin = 'https://demo-frontend.example';
  const { app } = createApp({ APP_ORIGINS: appOrigin });
  t.after(() => app.close());
  function preflight(origin) {
    return app.inject({
      method: 'OPTIONS', url: '/reports', headers: {
        origin, 'access-control-request-method': 'POST',
        'access-control-request-headers': 'authorization,idempotency-key',
      },
    });
  }
  assert.equal((await preflight(appOrigin)).headers['access-control-allow-origin'], appOrigin);
  assert.equal((await preflight('https://unrelated.example')).headers['access-control-allow-origin'], undefined);
  assert.equal((await app.inject('/health')).statusCode, 200);
  assert.equal((await app.inject('/ready')).statusCode, 503);
});
