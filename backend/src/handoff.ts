import type { FastifyInstance } from 'fastify';
import { requireHospitalStaff, requireViewer, type Authorization } from './authorization.js';
import type { Realtime } from './realtime.js';
import { idempotencyHeaders, idParams } from './reporting.js';
import { requireDatabase, type Database } from './supabase.js';

type Handoff = { alertId: string; incidentId: string; hospitalId: string };
type HandoffBody = { hospitalId: string; estimatedArrivalAt?: string; patientNeedsSummary?: string };

export function registerHandoff(app: FastifyInstance, auth: Authorization, database: Database, realtime: Realtime) {
  const options = { onRequest: auth.authenticate, schema: { params: idParams } };

  app.post<{ Params: { id: string }; Body: HandoffBody }>('/incidents/:id/handoff', {
    ...options,
    schema: {
      ...options.schema,
      headers: idempotencyHeaders,
      body: {
        type: 'object', required: ['hospitalId'], additionalProperties: false,
        properties: {
          hospitalId: idParams.properties.id,
          estimatedArrivalAt: { type: 'string', format: 'date-time' },
          patientNeedsSummary: { type: 'string', maxLength: 280 },
        },
      },
    },
  }, async (request, reply) => {
    const body = request.body;
    const result = await requireDatabase(database).rpc<Handoff & { replayed: boolean }>('handoff_select', {
      p_actor: requireViewer(request).id, p_incident: request.params.id,
      p_hospital: body.hospitalId, p_key: request.headers['idempotency-key'],
      p_eta: body.estimatedArrivalAt ?? null, p_summary: body.patientNeedsSummary?.trim() || null,
    });
    if (!result.replayed) {
      await Promise.all([
        realtime.publishIncident(result.incidentId, 'STATUS'),
        realtime.publishIncident(result.incidentId, 'HANDOFF'),
        realtime.publishHospital(result.hospitalId, result.alertId, 'SENT'),
      ]);
    }
    return reply.code(result.replayed ? 200 : 201).send(result);
  });

  app.get<{ Params: { id: string } }>('/incidents/:id/handoff', options, (request) =>
    requireDatabase(database).rpc('handoff_dispatch_view', {
      p_actor: requireViewer(request).id, p_incident: request.params.id,
    }),
  );

  app.get<{ Params: { id: string } }>('/hospitals/:id/alerts', options, (request) => {
    requireHospitalStaff(request, request.params.id);
    return requireDatabase(database).rpc('hospital_inbox', {
      p_actor: requireViewer(request).id, p_hospital: request.params.id,
    });
  });

  app.post<{ Params: { id: string; alertId: string }; Body: { readiness?: string } }>(
    '/hospitals/:id/alerts/:alertId/acknowledgment',
    {
      ...options,
      schema: {
        params: {
          ...idParams, required: ['id', 'alertId'],
          properties: { id: idParams.properties.id, alertId: idParams.properties.id },
        },
        body: {
          type: 'object', additionalProperties: false,
          properties: { readiness: { enum: ['READY', 'UNKNOWN', 'UNAVAILABLE'] } },
        },
      },
    },
    async (request) => {
      requireHospitalStaff(request, request.params.id);
      const result = await requireDatabase(database).rpc<Handoff & { changed: boolean }>('handoff_ack', {
        p_actor: requireViewer(request).id, p_hospital: request.params.id,
        p_alert: request.params.alertId, p_readiness: request.body?.readiness ?? null,
      });
      if (result.changed) {
        await Promise.all([
          realtime.publishIncident(result.incidentId, 'HANDOFF'),
          realtime.publishHospital(result.hospitalId, result.alertId, 'ACKNOWLEDGED'),
        ]);
      }
      return result;
    },
  );
}
