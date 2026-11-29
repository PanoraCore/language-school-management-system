import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, vi } from 'vitest';
import { server } from './server';

// No real sockets in tests: a stub that records listeners and does nothing.
vi.mock('socket.io-client', () => ({
  io: () => {
    const listeners = new Map<string, ((...args: unknown[]) => void)[]>();
    return {
      on: (event: string, fn: (...args: unknown[]) => void) => listeners.set(event, [...(listeners.get(event) ?? []), fn]),
      off: () => {},
      connect: () => {},
      disconnect: () => {},
      emit: () => {},
    };
  },
}));

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  server.resetHandlers();
  cleanup();
});
afterAll(() => server.close());

// jsdom doesn't implement these
window.scrollTo = () => {};
Element.prototype.scrollIntoView ??= () => {};
if (!window.matchMedia) {
  window.matchMedia = (query: string) =>
    ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList;
}
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;
