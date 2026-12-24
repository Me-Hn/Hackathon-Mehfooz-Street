import type { FastifyInstance } from 'fastify';
import { requireViewer, type Authorization } from './authorization.js';
import type { Realtime } from './realtime.js';
import { idParams } from './reporting.js';
import { createRouting, type DispatchCandidates } from './routing.js';
import { requireDatabase, type Database } from './supabase.js';

export function registerDispatch(
  app: FastifyInstance, auth: Authorization, database: Database, env: NodeJS.ProcessEnv, realtime: Realtime,
) {
  const router = createRouting(env.OSRM_URL);
  const duration = Number(env.DISPATCH_OFFER_SECONDS ?? 45);
  const timeout = Number.isInteger(duration) && duration >= 5 && duration <= 600 ? duration : 45;
  const protectedRoute = { onRequest: auth.authenticate };

  async function step(actor: string | null, incident: string, offer: string | null, action: string, driver: string | null) {
    const db = requireDatabase(database);
    const scope = { p_actor: actor, p_incident: incident, p_offer: offer };
    const ranked = action === 'ACCEPT' ? [] : await router.rankAmbulances(
      await db.rpc<DispatchCandidates>('dispatch_candidates', scope),
    );
    const result = await db.rpc('dispatch_step', {
      ...scope, p_action: action, p_driver: driver, p_ranked: ranked, p_timeout: timeout,
    });
    await realtime.publishIncident(incident, action === 'ACCEPT' ? 'ASSIGNMENT' : 'STATUS');
    return result;
  }

  app.post<{ Params: { id: string } }>('/incidents/:id/dispatch', {
    schema: { params: idParams },
  }, async (request, reply) => {
    const actor = await auth.incidentActor(request, reply, request.params.id);
    return step(actor, request.params.id, null, 'START', null);
  });

  app.get('/dispatch/offers', protectedRoute, (request) =>
    requireDatabase(database).rpc('dispatch_inbox', { p_actor: requireViewer(request).id }),
  );

  app.post<{ Params: { id: string; offerId: string }; Body: { action: string; driverId?: string } }>(
    '/incidents/:id/offers/:offerId/respond',
    {
      ...protectedRoute,
      schema: {
        params: {
          ...idParams,
          required: ['id', 'offerId'],
          properties: { id: idParams.properties.id, offerId: idParams.properties.id },
        },
        body: {
          type: 'object', required: ['action'], additionalProperties: false,
          properties: { action: { enum: ['ACCEPT', 'DECLINE', 'BUSY'] }, driverId: idParams.properties.id },
        },
      },
    },
    (request) => step(requireViewer(request).id, request.params.id, request.params.offerId,
      request.body.action, request.body.driverId ?? null),
  );

  app.post<{ Params: { id: string }; Body: { status: string } }>('/incidents/:id/status', {
    ...protectedRoute,
    schema: {
      params: idParams,
      body: {
        type: 'object', required: ['status'], additionalProperties: false,
        properties: { status: { enum: ['EN_ROUTE', 'PICKED_UP', 'TO_HOSPITAL', 'ARRIVED', 'CLOSED', 'CANCELLED'] } },
      },
    },
  }, async (request) => {
    const result = await requireDatabase(database).rpc('dispatch_status', {
      p_actor: requireViewer(request).id, p_incident: request.params.id, p_next: request.body.status,
    });
    await realtime.publishIncident(request.params.id, 'STATUS');
    return result;
  });
}
