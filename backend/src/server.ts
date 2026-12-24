import { existsSync } from 'node:fs';
import { createApp } from './app.js';
import { listenerSettings } from './config.js';

const localConfig = new URL('../../.env', import.meta.url);
if (existsSync(localConfig)) process.loadEnvFile(localConfig);

const listener = listenerSettings(process.env);
const { app } = createApp(process.env, true);

let stopping = false;
function shutdown() {
  if (stopping) {
    return;
  }
  stopping = true;
  void app.close().catch(() => {
    app.log.error('Backend shutdown failed');
    process.exitCode = 1;
  });
}

process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);

await app.listen(listener);
