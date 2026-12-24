import type { FastifyInstance } from 'fastify';
import { ApiError } from './api-error.js';
import { AuthError } from './auth-error.js';
import { guestKey, guestKeyHash, requireViewer, type Authorization } from './authorization.js';
import { requireDatabase, uuid, type Database } from './supabase.js';

type ReportBody = {
  category: string;
  longitude: number;
  latitude: number;
  landmark?: string;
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
  let currentMinute = 0;
  const guestSubmissions = new Map<string, number>();

  app.post<{ Body: ReportBody }>('/reports', {
    onRequest: async (request, reply) => {
      reply.header('cache-control', 'no-store');
      if (request.headers.authorization !== undefined) {
        await auth.authenticate(request, reply);
        return;
      }
      const second = Math.floor(Date.now() / 1000);
      const minute = Math.floor(second / 60);
      if (minute !== currentMinute) {
        currentMinute = minute;
        guestSubmissions.clear();
      }
      const attempts = guestSubmissions.get(request.ip) ?? 0;
      if (attempts >= 30) {
        return reply.header('retry-after', String(60 - second % 60)).code(429)
          .send({ message: 'Too many reports. Try again shortly.' });
      }
      guestSubmissions.set(request.ip, attempts + 1);
    },
    bodyLimit: 4096,
    schema: {
      headers: idempotencyHeaders,
      body: {
        type: 'object',
        additionalProperties: false,
        required: ['category', 'longitude', 'latitude'],
        properties: {
          category: { enum: ['MEDICAL', 'ROAD_ACCIDENT', 'OTHER'] },
          ...coordinates,
          landmark: { type: 'string', minLength: 1, maxLength: 160 },
          notes: { type: 'string', maxLength: 280 },
        },
      },
    },
  }, async (request, reply) => {
    const viewer = request.viewer;
    if (viewer && viewer.role !== 'CITIZEN') {
      throw new AuthError('FORBIDDEN');
    }
    const { category, longitude, latitude, notes } = request.body;
    const landmark = request.body.landmark?.trim() || '';
    const key = request.headers['idempotency-key'];
    if (viewer ? !landmark : typeof key !== 'string' || !guestKey.test(key)) {
      throw new ApiError('INVALID_REQUEST');
    }
    const result = await requireDatabase(database).rpc<{ replayed: boolean }>('create_emergency_report', {
      p_reporter: viewer?.id ?? null,
      p_key: viewer ? key : guestKeyHash(key),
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
    schema: { params: idParams },
  }, async (request, reply) => {
    const actor = await auth.incidentActor(request, reply, request.params.id);
    if (actor !== null) await auth.requireIncidentRead(request, request.params.id);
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
