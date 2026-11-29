import type { AuthClaims } from '../lib/tokens';

declare global {
  namespace Express {
    interface Request {
      /** Set by the authenticate middleware. */
      auth?: AuthClaims;
    }
  }
}

export {};
