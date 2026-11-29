import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { SOCKET_EVENTS } from '@lsms/shared';
import { getAccessToken, refreshSession } from '../api/client';
import { useInvalidate } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';

const SocketContext = createContext<Socket | null>(null);

/**
 * One Socket.IO connection per signed-in user. New messages and read receipts refresh the
 * messaging queries (conversation list, thread, unread badge) wherever they're shown.
 */
export function SocketProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [socket, setSocket] = useState<Socket | null>(null);
  const invalidate = useInvalidate();
  const invalidateRef = useRef(invalidate);
  invalidateRef.current = invalidate;

  useEffect(() => {
    if (!user) return;
    const s = io({
      path: '/socket.io',
      transports: ['websocket'],
      // read the latest token on every (re)connect; access tokens are short-lived
      auth: (cb) => cb({ token: getAccessToken() }),
    });
    s.on('connect_error', async (err) => {
      if (err.message === 'unauthorized') {
        try {
          await refreshSession();
          s.connect();
        } catch {
          /* session over — AuthContext will handle it */
        }
      }
    });
    const refreshMessages = () => void invalidateRef.current(['/messages']);
    s.on(SOCKET_EVENTS.messageNew, refreshMessages);
    s.on(SOCKET_EVENTS.conversationNew, refreshMessages);
    s.on(SOCKET_EVENTS.conversationRead, refreshMessages);
    setSocket(s);
    return () => {
      s.disconnect();
      setSocket(null);
    };
  }, [user]);

  return <SocketContext.Provider value={socket}>{children}</SocketContext.Provider>;
}

export const useSocket = () => useContext(SocketContext);
