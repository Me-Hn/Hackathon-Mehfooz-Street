import type { FastifyInstance } from 'fastify';
import { Server } from 'socket.io';
import type { Authorization } from './authorization.js';
import { requireDatabase, uuid, type Database } from './supabase.js';

type UpdateKind = 'STATUS' | 'ASSIGNMENT' | 'POSITION' | 'ROUTE' | 'HANDOFF';

export function registerRealtime(app: FastifyInstance, auth: Authorization, database: Database, origins: string[]) {
  const server = new Server(app.server, {
    maxHttpBufferSize: 16_384,
    cors: { origin: origins },
    allowRequest: (request, done) => done(null, !request.headers.origin || origins.includes(request.headers.origin)),
  });

  async function snapshot(token: unknown, incidentId: string) {
    const viewer = await auth.authenticateToken(token);
    return requireDatabase(database).rpc('tracking_snapshot', { p_actor: viewer.id, p_incident: incidentId });
  }

  server.use(async (socket, next) => {
    try {
      await auth.authenticateToken(socket.handshake.auth.token);
      socket.data.token = socket.handshake.auth.token;
      next();
    } catch {
      next(new Error('UNAUTHORIZED'));
    }
  });

  server.on('connection', (socket) => {
    socket.on('incident:subscribe', async (value: unknown, respond: unknown) => {
      if (typeof respond !== 'function') {
        return;
      }
      if (typeof value !== 'string' || !uuid.test(value) || socket.rooms.size >= 12) {
        respond({ ok: false, code: 'INVALID_SUBSCRIPTION' });
        return;
      }
      const incidentId = value.toLowerCase();
      try {
        const state = await snapshot(socket.data.token, incidentId);
        if (!socket.connected) {
          return;
        }
        await socket.join(`incident:${incidentId}`);
        respond({ ok: true, snapshot: state });
      } catch {
        respond({ ok: false, code: 'FORBIDDEN' });
      }
    });

    socket.on('incident:unsubscribe', (value: unknown) => {
      if (typeof value === 'string' && uuid.test(value)) {
        void socket.leave(`incident:${value.toLowerCase()}`);
      }
    });

    socket.on('hospital:subscribe', async (value: unknown, respond: unknown) => {
      if (typeof respond !== 'function') {
        return;
      }
      if (typeof value !== 'string' || !uuid.test(value) || socket.rooms.size >= 12) {
        respond({ ok: false, code: 'INVALID_SUBSCRIPTION' });
        return;
      }
      const hospitalId = value.toLowerCase();
      try {
        const viewer = await auth.authenticateToken(socket.data.token);
        if (!viewer.hospitals.includes(hospitalId) || !socket.connected) {
          respond({ ok: false, code: 'FORBIDDEN' });
          return;
        }
        await socket.join(`hospital:${hospitalId}`);
        respond({ ok: true });
      } catch {
        respond({ ok: false, code: 'FORBIDDEN' });
      }
    });

    socket.on('hospital:unsubscribe', (value: unknown) => {
      if (typeof value === 'string' && uuid.test(value)) {
        void socket.leave(`hospital:${value.toLowerCase()}`);
      }
    });
  });

  async function publishIncident(id: string, kind: UpdateKind) {
    const incidentId = id.toLowerCase();
    const room = `incident:${incidentId}`;
    const sockets = await server.in(room).fetchSockets();
    await Promise.allSettled(sockets.map(async (socket) => {
      try {
        if (kind === 'HANDOFF') {
          const viewer = await auth.authenticateToken(socket.data.token);
          const handoff = await requireDatabase(database).rpc('handoff_dispatch_view', {
            p_actor: viewer.id, p_incident: incidentId,
          });
          socket.emit('incident:handoff', { incidentId, handoff });
        } else {
          const state = await snapshot(socket.data.token, incidentId);
          socket.emit('incident:update', { incidentId, kind, snapshot: state });
        }
      } catch {
        if (kind !== 'HANDOFF') {
          await socket.leave(room);
        }
      }
    }));
  }

  async function publishHospital(hospitalId: string, alertId: string, kind: 'SENT' | 'ACKNOWLEDGED') {
    const room = `hospital:${hospitalId.toLowerCase()}`;
    const sockets = await server.in(room).fetchSockets();
    await Promise.allSettled(sockets.map(async (socket) => {
      try {
        const viewer = await auth.authenticateToken(socket.data.token);
        if (viewer.hospitals.includes(hospitalId.toLowerCase())) {
          socket.emit('hospital:alert', { hospitalId, alertId, kind });
          return;
        }
      } catch {
        // Membership could not be verified for this update.
      }
      await socket.leave(room);
    }));
  }

  app.addHook('preClose', async () => {
    server.disconnectSockets(true);
    server.engine.close();
  });
  return { publishIncident, publishHospital };
}

export type Realtime = ReturnType<typeof registerRealtime>;
