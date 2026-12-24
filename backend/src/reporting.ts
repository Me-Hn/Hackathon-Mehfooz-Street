import type { FastifyInstance } from 'fastify';
import { ApiError } from './api-error.js';
import { AuthError } from './auth-error.js';
import { requireViewer, type Authorization } from './authorization.js';
import { requireDatabase, uuid, type Database } from './supabase.js';

type ReportBody = {
  category: string;
  longitude: number;
  latitude: number;
  landmark: string;
  notes?: string;
};

const coordinates = {
  longitude: { type: 'number', minimum: -180, maximum: 180 },
  latitude: { type: 'number', minimum: -90, maximum: 90 },
};

export const idParams = {
  type: 'object',
  required: ['id'],
  properties: { id: { type: 'string', pattern: uuid.source.replaceAll('a-f', 'a-fA-F') } },
};

export const idempotencyHeaders = {
  type: 'object',
  required: ['idempotency-key'],
  properties: { 'idempotency-key': { type: 'string', pattern: '^[A-Za-z0-9._~-]{1,128}$' } },
};

export function registerReporting(app: FastifyInstance, auth: Authorization, database: Database) {
  app.post<{ Body: ReportBody }>('/reports', {
    onRequest: auth.authenticate,
    bodyLimit: 4096,
    schema: {
      headers: idempotencyHeaders,
      body: {
        type: 'object',
        additionalProperties: false,
        required: ['category', 'longitude', 'latitude', 'landmark'],
        properties: {
          category: { enum: ['MEDICAL', 'ROAD_ACCIDENT', 'OTHER'] },
          ...coordinates,
          landmark: { type: 'string', minLength: 1, maxLength: 160 },
          notes: { type: 'string', maxLength: 280 },
        },
      },
    },
  }, async (request, reply) => {
    const viewer = requireViewer(request);
    if (viewer.role !== 'CITIZEN') {
      throw new AuthError('FORBIDDEN');
    }
    const { category, longitude, latitude, notes } = request.body;
    const landmark = request.body.landmark.trim();
    if (!landmark) {
      throw new ApiError('INVALID_REQUEST');
    }
    const result = await requireDatabase(database).rpc<{ replayed: boolean }>('create_emergency_report', {
      p_reporter: viewer.id,
      p_key: request.headers['idempotency-key'],
      p_category: category,
      p_longitude: longitude,
      p_latitude: latitude,
      p_landmark: landmark,
      p_notes: notes?.trim() || null,
    });
    return reply.code(result.replayed ? 200 : 201).send(result);
  });

  app.get<{ Params: { id: string } }>('/reports/:id', {
    onRequest: auth.authenticate,
    schema: { params: idParams },
  }, async (request) => {
    const [report] = await requireDatabase(database).readRows('reports', {
      select: 'id,incident_id,category,longitude,latitude,landmark,notes,created_at',
      id: `eq.${request.params.id}`,
      reported_by: `eq.${requireViewer(request).id}`,
      limit: '1',
    });
    if (!report) {
      throw new ApiError('NOT_FOUND');
    }
    return report;
  });

  app.get<{ Params: { id: string } }>('/incidents/:id', {
    onRequest: auth.authenticate,
    schema: { params: idParams },
  }, async (request) => {
    await auth.requireIncidentRead(request, request.params.id);
    const [incident] = await requireDatabase(database).readRows('incidents', {
      select: 'id,category,status,longitude,latitude,created_at',
      id: `eq.${request.params.id}`,
      limit: '1',
    });
    if (!incident) {
      throw new ApiError('NOT_FOUND');
    }
    return incident;
  });
}
