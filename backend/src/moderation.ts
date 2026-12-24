import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { ApiError } from './api-error.js';
import { AuthError } from './auth-error.js';
import { requireViewer, type Authorization } from './authorization.js';
import { idParams } from './reporting.js';
import { requireDatabase, type Database } from './supabase.js';

export function registerModeration(app: FastifyInstance, auth: Authorization, database: Database) {
  let currentMinute = 0;
  const usage = new Map<string, number>();

  async function authorize(request: FastifyRequest, reply: FastifyReply) {
    const viewer = requireViewer(request);
    if (viewer.role !== 'MODERATOR') {
      throw new AuthError('FORBIDDEN');
    }
    const minute = Math.floor(Date.now() / 60000);
    if (minute !== currentMinute) {
      currentMinute = minute;
      usage.clear();
    }
    const count = usage.get(viewer.id) ?? 0;
    if (count >= 60) {
      reply.header('retry-after', String(60 - Math.floor(Date.now() / 1000) % 60));
      throw new ApiError('TOO_MANY_REQUESTS');
    }
    usage.set(viewer.id, count + 1);
  }

  const onRequest = [auth.authenticate, authorize];
  app.get('/moderation/queue', { onRequest }, (request) =>
    requireDatabase(database).rpc('moderation_queue', { p_actor: requireViewer(request).id }),
  );

  app.post<{ Params: { id: string }; Body: { decision: string; reason: string } }>('/moderation/flags/:id/review', {
    onRequest,
    schema: {
      params: idParams,
      body: {
        type: 'object', required: ['decision', 'reason'], additionalProperties: false,
        properties: {
          decision: { enum: ['DISMISS', 'INVESTIGATE', 'REVIEWED'] },
          reason: { type: 'string', minLength: 1, maxLength: 280 },
        },
      },
    },
  }, (request) => {
    const reason = request.body.reason.trim();
    if (!reason) {
      throw new ApiError('INVALID_REQUEST');
    }
    return requireDatabase(database).rpc('moderation_review', {
      p_actor: requireViewer(request).id, p_flag: request.params.id, p_decision: request.body.decision, p_reason: reason,
    });
  });
}
