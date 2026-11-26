import { waitFor, within } from '@testing-library/react';
import { http } from 'msw';
import { describe, expect, it } from 'vitest';
import {
  findRequest,
  meCouple,
  problem,
  searchIfood,
  server,
  session,
  LAURA_ID,
} from '@/test/api-mocks';
import { setMedia } from '@/test/match-media';
import { renderApp } from '@/test/render-app';
import { paidByLabel, toSearchResults } from './api/search';

const DESKTOP = '(min-width: 64rem)';
/** Computador largo (≥ 1280px): a busca do cabeçalho é o campo inteiro, não só a lupa. */
const WIDE_HEADER = '(min-width: 80rem)';

describe('Busca do cabeçalho', () => {
  it('busca na API e mostra grupos Pessoal e Casal, com quem pagou do ponto de vista de quem vê', async () => {
    setMedia(DESKTOP, true);
    setMedia(WIDE_HEADER, true);
    session.user = meCouple;
    const { user, screen } = renderApp('/');
    const input = await screen.findByRole('combobox', { name: /Buscar lançamentos/ });
    await user.type(input, 'ifood');

    const listbox = await screen.findByRole('listbox');
    await waitFor(() => {
      expect(within(listbox).getAllByRole('option')).toHaveLength(3);
    });
    expect(listbox).toHaveTextContent('Laura pagou');
    expect(listbox).toHaveTextContent('você pagou');
    const request = findRequest('GET', '/api/search');
    expect(request).toBeDefined();
  });

  it('não busca com menos de 2 caracteres', async () => {
    setMedia(DESKTOP, true);
    setMedia(WIDE_HEADER, true);
    session.user = meCouple;
    const { user, screen } = renderApp('/');
    await user.type(await screen.findByRole('combobox', { name: /Buscar lançamentos/ }), 'i');
    await new Promise((r) => setTimeout(r, 300));
    expect(findRequest('GET', '/api/search')).toBeUndefined();
  });

  it('erro na busca oferece tentar de novo', async () => {
    setMedia(DESKTOP, true);
    setMedia(WIDE_HEADER, true);
    session.user = meCouple;
    server.use(http.get('*/api/search', () => problem(500, 'internal_error')));
    const { user, screen } = renderApp('/');
    await user.type(await screen.findByRole('combobox', { name: /Buscar lançamentos/ }), 'ifood');
    // 5xx repete 2× (padrão do QueryClient) antes de mostrar o erro.
    expect(
      await screen.findByRole('button', { name: /Tentar de novo/ }, { timeout: 8000 }),
    ).toBeVisible();
  }, 12_000);
});

describe('toSearchResults', () => {
  it('despesa com sinal negativo, cor da categoria e ex-membro rotulado', () => {
    const me = {
      ...meCouple,
      households: meCouple.households.map((h) => ({
        ...h,
        members: h.members.map((m) =>
          m.userId === LAURA_ID ? { ...m, former: true, leftAt: '2026-11-20T12:00:00.000Z' } : m,
        ),
      })),
    };
    const r = toSearchResults(searchIfood, me);
    expect(r.total).toBe(3);
    expect(r.personal[0]).toMatchObject({
      amountCents: -4590,
      categoryColor: 3,
      scope: 'personal',
    });
    expect(r.personal[0]?.paidBy).toBeUndefined();
    expect(r.couple[0]?.paidBy).toEqual({ label: 'Laura (ex-membro) pagou', member: 2 });
    expect(r.couple[1]?.paidBy).toEqual({ label: 'você pagou', member: 1 });
  });

  it('quem pagou e não está mais na lista vira "ex-membro"', () => {
    expect(paidByLabel(undefined)).toBe('ex-membro pagou');
  });
});
