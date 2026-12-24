import cors from '@fastify/cors';
import Fastify, { LogController } from 'fastify';
import { registerAuthorization } from './authorization.js';
import { allowedOrigins } from './config.js';
import { registerDuplicateReview } from './duplicate-review.js';
import { registerDispatch } from './dispatch.js';
import { registerDonorReadiness } from './donor-readiness.js';
import { registerFamilyBlood } from './family-blood.js';
import { registerHandoff } from './handoff.js';
import { registerModeration } from './moderation.js';
import { registerRealtime } from './realtime.js';
import { registerReporting } from './reporting.js';
import { createSupabase } from './supabase.js';
import { registerTracking } from './tracking.js';

export function createApp(env = process.env, logger = false) {
  const origins = allowedOrigins(env);
  const app = Fastify({
    logger: logger ? { serializers: { req: (request) => ({ method: request.method }) } } : false,
    logController: new LogController({ disableRequestLogging: true }),
    ajv: { customOptions: { coerceTypes: false } },
  });
  void app.register(cors, {
    origin: origins,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type', 'Idempotency-Key'],
  });

  app.get('/health', async () => ({ status: 'ok' }));

  const database = createSupabase(env);
  app.get('/ready', async (_, reply) => {
    const ready = await database?.ready();
    return reply.code(ready ? 200 : 503).send({ status: ready ? 'ready' : 'unavailable' });
  });
  const authorization = registerAuthorization(app, database);
  const realtime = registerRealtime(app, authorization, database, origins);
  registerReporting(app, authorization, database);
  registerDuplicateReview(app, authorization, database);
  registerDispatch(app, authorization, database, env, realtime);
  registerTracking(app, authorization, database, env, realtime);
  registerHandoff(app, authorization, database, realtime);
  registerModeration(app, authorization, database);
  registerDonorReadiness(app, authorization, database);
  registerFamilyBlood(app, authorization, database);
  return { app, authorization };
}
