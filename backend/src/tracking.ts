import type { FastifyInstance } from 'fastify';
import { AuthError } from './auth-error.js';
import { requireViewer, type Authorization } from './authorization.js';
import { savedDemoRoute } from './demo-routes.js';
import type { Realtime } from './realtime.js';
import { idParams } from './reporting.js';
import { createRouting, type Coordinate, type Route } from './routing.js';
import { requireDatabase, type Database } from './supabase.js';

type Context = { leg: 'PICKUP' | 'HOSPITAL'; destination: string | null; start: Coordinate; finish: Coordinate };
type Session = { id: string; step: number; route: Route };
type Timer = { sessionId: string; timeout?: NodeJS.Timeout };

export function sampleRoute(points: Coordinate[], segments = 12): Coordinate[] {
  const cumulative = [0];
  for (let index = 1; index < points.length; index++) {
    const [fromLon, fromLat] = points[index - 1];
    const [toLon, toLat] = points[index];
    cumulative.push(cumulative[index - 1] + Math.hypot(toLon - fromLon, toLat - fromLat));
  }
  const total = cumulative[cumulative.length - 1];
  const result = [points[0]];
  let edge = 1;
  for (let frame = 1; frame < segments; frame++) {
    const distance = total * frame / segments;
    while (edge < cumulative.length - 1 && cumulative[edge] <= distance) {
      edge++;
    }
    const from = points[edge - 1];
    const to = points[edge];
    const width = cumulative[edge] - cumulative[edge - 1];
    const factor = width === 0 ? 0 : (distance - cumulative[edge - 1]) / width;
    result.push([from[0] + (to[0] - from[0]) * factor, from[1] + (to[1] - from[1]) * factor]);
  }
  result.push(points[points.length - 1]);
  return result;
}

export function registerTracking(
  app: FastifyInstance, auth: Authorization, database: Database, env: NodeJS.ProcessEnv, realtime: Realtime,
) {
  const routing = createRouting(env.OSRM_URL);
  const running = new Map<string, Timer>();
  const intervalMs = 2000;
  const options = { onRequest: auth.authenticate, schema: { params: idParams } };

  function clear(incidentId: string) {
    const current = running.get(incidentId);
    if (current?.timeout) {
      clearTimeout(current.timeout);
    }
    running.delete(incidentId);
  }

  function run(incidentId: string, session: Session) {
    if (running.get(incidentId)?.sessionId === session.id) {
      return;
    }
    clear(incidentId);
    const timer: Timer = { sessionId: session.id };
    running.set(incidentId, timer);
    const points = sampleRoute(session.route.points);
    let step = session.step + 1;

    async function tick() {
      if (running.get(incidentId) !== timer) {
        return;
      }
      try {
        const [longitude, latitude] = points[step];
        const state = await requireDatabase(database).rpc<{ active: boolean; changed: boolean }>('tracking_tick', {
          p_session: session.id, p_step: step, p_longitude: longitude, p_latitude: latitude, p_last: step === points.length - 1,
        });
        if (state.changed) {
          await realtime.publishIncident(incidentId, 'POSITION');
        }
        if (running.get(incidentId) !== timer) {
          return;
        }
        if (state.active) {
          step++;
          timer.timeout = setTimeout(tick, intervalMs).unref();
          return;
        }
        clear(incidentId);
      } catch {
        if (running.get(incidentId) === timer) {
          clear(incidentId);
        }
        app.log.warn('A demo simulator tick could not be saved');
      }
    }

    timer.timeout = setTimeout(tick, 0).unref();
  }

  app.get<{ Params: { id: string } }>('/incidents/:id/tracking', { schema: options.schema }, async (request, reply) => {
    const actor = await auth.incidentActor(request, reply, request.params.id);
    return requireDatabase(database).rpc('tracking_snapshot', { p_actor: actor, p_incident: request.params.id });
  });

  app.post<{ Params: { id: string } }>('/incidents/:id/tracking/simulation', options, async (request) => {
    if (env.DEMO_SIMULATION !== 'true') {
      throw new AuthError('FORBIDDEN');
    }
    const incidentId = request.params.id.toLowerCase();
    const db = requireDatabase(database);
    const scope = { p_actor: requireViewer(request).id, p_incident: incidentId };
    const context = await db.rpc<Context | null>('tracking_context', scope);
    const route = context && (await routing.route(context.start, context.finish) ?? savedDemoRoute(context.start, context.finish));
    if (!route || !context) {
      return { incidentId, routeState: 'UNAVAILABLE', simulated: true, etaBasis: 'UNKNOWN' };
    }
    const session = await db.rpc<Session>('tracking_start', {
      ...scope, p_leg: context.leg, p_destination: context.destination, p_route: route,
    });
    await realtime.publishIncident(incidentId, 'ROUTE');
    run(incidentId, session);
    return { incidentId, routeState: 'AVAILABLE', simulated: true, route: session.route };
  });

  app.delete<{ Params: { id: string } }>('/incidents/:id/tracking/simulation', options, async (request, reply) => {
    const incidentId = request.params.id.toLowerCase();
    await requireDatabase(database).rpc('tracking_stop', { p_actor: requireViewer(request).id, p_incident: incidentId });
    clear(incidentId);
    await realtime.publishIncident(incidentId, 'ROUTE');
    return reply.code(204).send();
  });

  app.addHook('preClose', async () => {
    for (const id of running.keys()) {
      clear(id);
    }
  });
}
