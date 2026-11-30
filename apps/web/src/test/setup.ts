import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { useToastStore } from '@/components/ui/toast';
import { useLaunchStore } from '@/stores/launch-store';
import { useRecurringDraftStore } from '@/stores/recurring-draft-store';
import { server, session } from './api-mocks';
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

// Restauração de scroll do router chama window.scrollTo (jsdom não implementa).
window.scrollTo = () => undefined;

resetMatchMedia();

// Rotas são carregadas sob demanda (lazy): o primeiro import de uma tela (com Recharts) entra na
// espera do findBy/waitFor. Com os arquivos em paralelo e a máquina carregada, passou de 10s
// (reproduzido com a suíte levando 94s em vez de 40s); 15s dá folga sem esconder falhas reais.
configure({ asyncUtilTimeout: 15_000 });

// MSW: qualquer requisição sem handler falha o teste (nada sai para a rede).
beforeAll(() => {
  server.listen({ onUnhandledFrame: 'error' });
});
afterAll(() => {
  server.close();
});

afterEach(() => {
  cleanup();
  server.resetHandlers();
  session.reset();
  useToastStore.setState({ toasts: [] });
  useLaunchStore.setState({ open: false, everOpened: false, preset: {} });
  useRecurringDraftStore.setState({ draft: null });
  localStorage.clear();
  sessionStorage.clear();
  resetMatchMedia();
});
