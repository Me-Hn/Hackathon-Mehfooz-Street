import type { FastifyInstance, FastifyRequest } from 'fastify';
import { ApiError } from './api-error.js';
import { AuthError } from './auth-error.js';
import { requireHospitalStaff, requireViewer, type Authorization } from './authorization.js';
import { idempotencyHeaders, idParams } from './reporting.js';
import { requireDatabase, type Database } from './supabase.js';

const bloodGroup = { enum: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] };
const city = { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9 -]{1,38}[A-Za-z0-9]$' };
const phone = { type: 'string', pattern: '^[+]?[0-9]{7,15}$' };
const units = { type: 'integer', minimum: 1 };
const hospitalLocation = { type: 'string', minLength: 3, maxLength: 160 };

type DonorProfile = { bloodGroup: string; city: string; phone: string; available: boolean; consent: true };
type BloodRequest = {
  bloodGroup: string; units: number; hospitalLocation: string; city: string; contactPhone: string;
};

function citizen(request: FastifyRequest) {
  const viewer = requireViewer(request);
  if (viewer.role !== 'CITIZEN') throw new AuthError('FORBIDDEN');
  return viewer.id;
}

function normalizeCity(value: string) {
  const normalized = value.trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9 -]{1,38}[A-Z0-9]$/.test(normalized)) {
    throw new ApiError('INVALID_REQUEST');
  }
  return normalized;
}

export function registerFamilyBlood(app: FastifyInstance, auth: Authorization, database: Database) {
  const options = { onRequest: auth.authenticate };

  app.get('/blood/donor-profile', options, (request) =>
    requireDatabase(database).rpc('family_donor_get', { p_actor: citizen(request) }),
  );

  app.put<{ Body: DonorProfile }>('/blood/donor-profile', {
    ...options,
    schema: {
      body: {
        type: 'object', additionalProperties: false,
        required: ['bloodGroup', 'city', 'phone', 'available', 'consent'],
        properties: { bloodGroup, city, phone, available: { type: 'boolean' }, consent: { const: true } },
      },
    },
  }, (request) => requireDatabase(database).rpc('family_donor_upsert', {
    p_actor: citizen(request), p_group: request.body.bloodGroup,
    p_city: normalizeCity(request.body.city), p_phone: request.body.phone,
    p_available: request.body.available,
  }));

  app.post<{ Body: BloodRequest }>('/blood/requests', {
    ...options,
    bodyLimit: 4096,
    schema: {
      headers: idempotencyHeaders,
      body: {
        type: 'object', additionalProperties: false,
        required: ['bloodGroup', 'units', 'hospitalLocation', 'city', 'contactPhone'],
        properties: { bloodGroup, units, hospitalLocation, city, contactPhone: phone },
      },
    },
  }, async (request, reply) => {
    const location = request.body.hospitalLocation.trim();
    if (location.length < 3) throw new ApiError('INVALID_REQUEST');
    const result = await requireDatabase(database).rpc<{ replayed: boolean }>('family_blood_request_create', {
      p_actor: citizen(request), p_key: request.headers['idempotency-key'],
      p_group: request.body.bloodGroup, p_units: request.body.units,
      p_hospital_location: location, p_city: normalizeCity(request.body.city),
      p_contact_phone: request.body.contactPhone,
    });
    return reply.code(result.replayed ? 200 : 201).send(result);
  });

  app.get('/blood/requests/mine', options, (request) =>
    requireDatabase(database).rpc('family_blood_requests_owned', { p_actor: citizen(request) }),
  );

  app.get('/blood/requests/matching', options, (request) =>
    requireDatabase(database).rpc('family_blood_requests_matching', { p_actor: citizen(request) }),
  );

  app.get<{ Params: { id: string } }>('/hospitals/:id/family-blood-requests', {
    ...options, schema: { params: idParams },
  }, (request) => {
    requireHospitalStaff(request, request.params.id);
    return requireDatabase(database).rpc('family_blood_requests_hospital', {
      p_actor: requireViewer(request).id, p_hospital: request.params.id,
    });
  });

  app.post<{ Params: { id: string } }>('/blood/requests/:id/donor-response', {
    ...options, schema: { params: idParams },
  }, (request) => requireDatabase(database).rpc('family_blood_respond_donor', {
    p_actor: citizen(request), p_request: request.params.id,
  }));

  app.post<{
    Params: { id: string; requestId: string }; Body: { units: number; contactPhone: string };
  }>('/hospitals/:id/family-blood-requests/:requestId/responses', {
    ...options,
    schema: {
      params: {
        ...idParams, required: ['id', 'requestId'],
        properties: { id: idParams.properties.id, requestId: idParams.properties.id },
      },
      body: {
        type: 'object', additionalProperties: false, required: ['units', 'contactPhone'],
        properties: { units, contactPhone: phone },
      },
    },
  }, (request) => {
    requireHospitalStaff(request, request.params.id);
    return requireDatabase(database).rpc('family_blood_respond_hospital', {
      p_actor: requireViewer(request).id, p_hospital: request.params.id,
      p_request: request.params.requestId, p_units: request.body.units,
      p_contact_phone: request.body.contactPhone,
    });
  });

  app.post<{ Params: { id: string }; Body: { status: 'FULFILLED' | 'CANCELLED' } }>(
    '/blood/requests/:id/close', {
      ...options,
      schema: {
        params: idParams,
        body: {
          type: 'object', additionalProperties: false, required: ['status'],
          properties: { status: { enum: ['FULFILLED', 'CANCELLED'] } },
        },
      },
    },
    (request) => requireDatabase(database).rpc('family_blood_request_close', {
      p_actor: citizen(request), p_request: request.params.id, p_status: request.body.status,
    }),
  );
}
