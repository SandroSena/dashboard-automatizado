import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
import { resetMatchMedia } from './match-media';

// jsdom não implementa APIs usadas pelo Radix e pelo Recharts.
class ResizeObserverStub {
  observe(): void {
    /* noop */
  }
  unobserve(): void {
    /* noop */
  }
  disconnect(): void {
    /* noop */
  }
}

Object.assign(globalThis, { ResizeObserver: ResizeObserverStub });
Object.assign(Element.prototype, {
  hasPointerCapture: () => false,
  releasePointerCapture: () => undefined,
  scrollIntoView: () => undefined,
});

resetMatchMedia();

afterEach(() => {
  cleanup();
  localStorage.clear();
  resetMatchMedia();
});
