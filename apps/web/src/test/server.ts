import { setupServer } from 'msw/node';

/** MSW server shared by all web tests; tests add handlers with server.use(...). */
export const server = setupServer();
