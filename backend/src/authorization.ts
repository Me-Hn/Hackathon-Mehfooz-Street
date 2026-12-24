import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { AuthError } from './auth-error.js';
import { uuid, type Database, type Viewer } from './supabase.js';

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

  return { authenticate, authenticateToken, requireIncidentRead };
}

export type Authorization = ReturnType<typeof registerAuthorization>;
