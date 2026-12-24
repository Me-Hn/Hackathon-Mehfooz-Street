import { createHash } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { AuthError } from './auth-error.js';
import { requireDatabase, uuid, type Database, type Viewer } from './supabase.js';

export const guestKey = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function guestKeyHash(key: unknown) {
  if (typeof key !== 'string' || !guestKey.test(key)) {
    throw new AuthError('FORBIDDEN');
  }
  return createHash('sha256').update(key).digest('hex');
}

declare module 'fastify' {
  interface FastifyRequest {
    viewer: Viewer | null;
  }
}

export function requireViewer(request: FastifyRequest): Viewer {
  if (!request.viewer) {
    throw new AuthError('UNAUTHORIZED');
  }
  return request.viewer;
}

export function requireProviderDispatcher(request: FastifyRequest, providerId: string) {
  const viewer = requireViewer(request);
  if (!viewer.providers.some(({ id, role }) => id === providerId.toLowerCase() && role === 'DISPATCHER')) {
    throw new AuthError('FORBIDDEN');
  }
}

export function requireHospitalStaff(request: FastifyRequest, hospitalId: string) {
  if (!requireViewer(request).hospitals.includes(hospitalId.toLowerCase())) {
    throw new AuthError('FORBIDDEN');
  }
}

export function registerAuthorization(app: FastifyInstance, supabase: Database) {
  app.decorateRequest('viewer', null);

  async function authenticateToken(token: unknown) {
    if (typeof token !== 'string' || !/^[a-z0-9_-]+[.][a-z0-9_-]+[.][a-z0-9_-]+$/i.test(token)) {
      throw new AuthError('UNAUTHORIZED');
    }
    if (!supabase) {
      throw new AuthError('AUTH_UNAVAILABLE');
    }

    const profileId = await supabase.verifyUser(token);
    if (!profileId) {
      throw new AuthError('UNAUTHORIZED');
    }

    const viewer = await supabase.getViewer(profileId);
    if (!viewer) {
      throw new AuthError('FORBIDDEN');
    }
    return viewer;
  }

  async function authenticate(request: FastifyRequest, reply: FastifyReply) {
    reply.header('cache-control', 'no-store');
    const token = request.headers.authorization?.match(/^Bearer (.+)$/i)?.[1];
    request.viewer = await authenticateToken(token);
  }

  async function requireIncidentRead(request: FastifyRequest, incidentId: string) {
    const viewer = requireViewer(request);
    if (!supabase || !uuid.test(incidentId) || !await supabase.canReadIncident(viewer, incidentId.toLowerCase())) {
      throw new AuthError('FORBIDDEN');
    }
  }

  async function authorizeGuest(key: unknown, incidentId: string) {
    const hash = guestKeyHash(key);
    const [incident] = await requireDatabase(supabase).readRows<{ id: string }>('incidents', {
      select: 'id', id: `eq.${incidentId.toLowerCase()}`, guest_key_hash: `eq.${hash}`, limit: '1',
    });
    if (incident?.id !== incidentId.toLowerCase()) {
      throw new AuthError('FORBIDDEN');
    }
    return null;
  }

  async function incidentActor(request: FastifyRequest, reply: FastifyReply, incidentId: string) {
    reply.header('cache-control', 'no-store');
    const key = request.headers.authorization?.match(/^Guest (.+)$/i);
    if (key) {
      return authorizeGuest(key[1], incidentId);
    }
    await authenticate(request, reply);
    return requireViewer(request).id;
  }

  app.get('/auth/me', {
    onRequest: authenticate,
    schema: {
      response: {
        200: {
          type: 'object',
          required: ['id', 'role', 'donor', 'providers', 'hospitals'],
          properties: {
            id: { type: 'string' },
            role: { enum: ['CITIZEN', 'MODERATOR'] },
            donor: { type: 'boolean' },
            providers: {
              type: 'array',
              items: {
                type: 'object',
                properties: { id: { type: 'string' }, role: { enum: ['DISPATCHER', 'DRIVER'] } },
              },
            },
            hospitals: { type: 'array', items: { type: 'string' } },
          },
        },
      },
    },
  }, async (request) => requireViewer(request));

  return { authenticate, authenticateToken, requireIncidentRead, authorizeGuest, incidentActor };
}

export type Authorization = ReturnType<typeof registerAuthorization>;
