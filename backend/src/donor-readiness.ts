import type { FastifyInstance } from 'fastify';
import { ApiError } from './api-error.js';
import { requireHospitalStaff, requireViewer, type Authorization } from './authorization.js';
import { idempotencyHeaders, idParams } from './reporting.js';
import { requireDatabase, type Database } from './supabase.js';

type MatchFields = { bloodGroup: string; broadArea: string };
const matchFields = {
  bloodGroup: { enum: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] },
  broadArea: { type: 'string', minLength: 3, maxLength: 40 },
};

function match(body: MatchFields) {
  const area = body.broadArea.trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9 -]{1,38}[A-Z0-9]$/.test(area)) {
    throw new ApiError('INVALID_REQUEST');
  }
  return { p_group: body.bloodGroup, p_area: area };
}

export function registerDonorReadiness(app: FastifyInstance, auth: Authorization, database: Database) {
  const options = { onRequest: auth.authenticate };
  const resource = { ...options, schema: { params: idParams } };

  app.get('/donor/profile', options, (request) =>
    requireDatabase(database).rpc('donor_get', { p_actor: requireViewer(request).id }),
  );

  app.put<{ Body: MatchFields & { available: boolean; consent: true } }>('/donor/profile', {
    ...options,
    schema: {
      body: {
        type: 'object', additionalProperties: false, required: ['bloodGroup', 'broadArea', 'available', 'consent'],
        properties: { ...matchFields, available: { type: 'boolean' }, consent: { const: true } },
      },
    },
  }, (request) => requireDatabase(database).rpc('donor_register', {
    ...match(request.body), p_actor: requireViewer(request).id,
    p_available: request.body.available, p_consent: request.body.consent,
  }));

  app.delete('/donor/profile', options, async (request, reply) => {
    await requireDatabase(database).rpc('donor_withdraw', { p_actor: requireViewer(request).id });
    return reply.code(204).send();
  });

  app.get('/donor/alerts', options, (request) =>
    requireDatabase(database).rpc('donor_inbox', { p_actor: requireViewer(request).id }),
  );

  app.post<{ Params: { id: string }; Body: { response: 'INTERESTED' | 'DECLINED' } }>(
    '/donor/alerts/:id/respond',
    {
      ...resource,
      schema: {
        ...resource.schema,
        body: {
          type: 'object', required: ['response'], additionalProperties: false,
          properties: { response: { enum: ['INTERESTED', 'DECLINED'] } },
        },
      },
    },
    (request) => requireDatabase(database).rpc('donor_respond', {
      p_actor: requireViewer(request).id, p_alert: request.params.id, p_response: request.body.response,
    }),
  );

  app.get<{ Params: { id: string } }>('/hospitals/:id/blood-requests', resource, (request) => {
    requireHospitalStaff(request, request.params.id);
    return requireDatabase(database).rpc('blood_requests_list', {
      p_actor: requireViewer(request).id, p_hospital: request.params.id,
    });
  });

  app.post<{ Params: { id: string }; Body: MatchFields & { expiresAt: string } }>('/hospitals/:id/blood-requests', {
    ...resource,
    schema: {
      ...resource.schema,
      headers: idempotencyHeaders,
      body: {
        type: 'object', required: ['bloodGroup', 'broadArea', 'expiresAt'], additionalProperties: false,
        properties: { ...matchFields, expiresAt: { type: 'string', format: 'date-time' } },
      },
    },
  }, async (request, reply) => {
    requireHospitalStaff(request, request.params.id);
    const result = await requireDatabase(database).rpc<{ replayed: boolean }>('blood_request_create', {
      ...match(request.body), p_actor: requireViewer(request).id, p_hospital: request.params.id,
      p_key: request.headers['idempotency-key'], p_expires: request.body.expiresAt,
    });
    return reply.code(result.replayed ? 200 : 201).send(result);
  });

  app.post<{ Params: { id: string; requestId: string } }>('/hospitals/:id/blood-requests/:requestId/close', {
    ...options,
    schema: {
      params: {
        ...idParams, required: ['id', 'requestId'],
        properties: { id: idParams.properties.id, requestId: idParams.properties.id },
      },
    },
  }, (request) => {
    requireHospitalStaff(request, request.params.id);
    return requireDatabase(database).rpc('blood_request_close', {
      p_actor: requireViewer(request).id, p_hospital: request.params.id, p_request: request.params.requestId,
    });
  });
}
