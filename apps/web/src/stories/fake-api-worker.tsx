/**
 * API falsa (a mesma dos testes, `src/test/fake-api.ts`) servida por um Service Worker do MSW
 * dentro do Storybook: as telas da Fase 3 rodam com o roteador e as queries de verdade.
 */
import type { MeResponse } from '@repo/shared';
import { http, HttpResponse } from 'msw';
import { setupWorker } from 'msw/browser';
import { useState, type ReactNode } from 'react';
import { fake, fakeHandlers, seedFake } from '@/test/fake-api';

const SANDRO = '0193a000-0000-7000-8000-000000000001';
const LAURA = '0193a000-0000-7000-8000-000000000002';
const HOUSEHOLD = '0193a000-0000-7000-8000-0000000000aa';

let started: Promise<unknown> | undefined;

/** Liga o worker uma vez (loader do Storybook). */
export function startFakeApi(): Promise<unknown> {
  started ??= setupWorker(
    http.get('*/api/me', () =>
      fake.user ? HttpResponse.json(fake.user) : new HttpResponse(null, { status: 401 }),
    ),
    http.get('*/api/search', () =>
      HttpResponse.json({ query: '', total: 0, personal: { total: 0, items: [] }, households: [] }),
    ),
    ...fakeHandlers,
  ).start({
    onUnhandledFrame: 'bypass',
    quiet: true,
    serviceWorker: { url: './mockServiceWorker.js' },
  });
  return started;
}

export interface FakeApiProps {
  user: MeResponse;
  empty?: boolean;
  /** Atraso das respostas (ms) para ver skeletons. */
  delayMs?: number;
  children: ReactNode;
}

/** Semeia a API falsa antes de montar a tela (uma vez por story). */
export function FakeApi({ user, empty = false, delayMs = 0, children }: FakeApiProps) {
  const [ready] = useState(() => {
    seedFake({
      empty,
      householdId: user.households.length > 0 ? HOUSEHOLD : undefined,
      sandroId: SANDRO,
      lauraId: LAURA,
    });
    fake.user = user;
    fake.delayMs = delayMs;
    return true;
  });
  return ready ? children : null;
}
