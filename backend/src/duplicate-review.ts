import type { FastifyInstance } from 'fastify';
import { requireViewer, type Authorization } from './authorization.js';
import { idParams } from './reporting.js';
import { requireDatabase, type Database } from './supabase.js';

export function registerDuplicateReview(app: FastifyInstance, auth: Authorization, database: Database) {
  app.get('/duplicate-suggestions', { onRequest: auth.authenticate }, (request) =>
    requireDatabase(database).rpc('list_duplicate_suggestions', { p_actor: requireViewer(request).id }),
  );

  app.post<{ Params: { id: string }; Body: { decision: 'LINK' | 'KEEP_SEPARATE' } }>(
    '/duplicate-suggestions/:id/review',
    {
      onRequest: auth.authenticate,
      schema: {
        params: idParams,
        body: {
          type: 'object',
          required: ['decision'],
          properties: { decision: { enum: ['LINK', 'KEEP_SEPARATE'] } },
          additionalProperties: false,
        },
      },
    },
    (request) => requireDatabase(database).rpc('review_duplicate_suggestion', {
      p_actor: requireViewer(request).id,
      p_suggestion: request.params.id,
      p_decision: request.body.decision,
    }),
  );
}
