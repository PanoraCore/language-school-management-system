import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { config } from '../config';
import { logger } from '../lib/logger';
import { verifyAccessToken } from '../lib/tokens';

let io: Server | null = null;

export const userRoom = (userId: string) => `user:${userId}`;

/**
 * Socket.IO server. Clients authenticate with their access token and are placed in a
 * personal room; the API pushes events to the rooms of the users concerned.
 */
export function attachSocketServer(server: HttpServer) {
  io = new Server(server, {
    path: '/socket.io',
    cors: { origin: config.WEB_ORIGIN, credentials: true },
  });

  io.use((socket, next) => {
    try {
      const token = socket.handshake.auth?.token as string | undefined;
      if (!token) return next(new Error('unauthorized'));
      socket.data.auth = verifyAccessToken(token);
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    const userId = socket.data.auth.sub as string;
    socket.join(userRoom(userId));
    logger.debug({ userId }, 'socket connected');
  });

  return io;
}

/** Sends an event to every connected socket of the given users. No-op when sockets aren't running. */
export function emitToUsers(userIds: string[], event: string, payload: unknown) {
  if (!io || userIds.length === 0) return;
  io.to(userIds.map(userRoom)).emit(event, payload);
}

export async function closeSocketServer() {
  await io?.close();
  io = null;
}
