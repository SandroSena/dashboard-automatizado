import { waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { addMonths, formatMonthTitle } from '@/lib/format';
import { meSolo, session } from '@/test/api-mocks';
import { addPurchase, CAT, thisMonth } from '@/test/fake-api';
import { setMedia } from '@/test/match-media';
import { currentHref, renderApp, type AppHarness } from '@/test/render-app';

const DESKTOP = '(min-width: 64rem)';
const WIDE_HEADER = '(min-width: 80rem)';
const next = addMonths(thisMonth(), 1);
const title = (ym: string) => {
  const t = formatMonthTitle(ym);
  return t.charAt(0).toUpperCase() + t.slice(1);
};

/** Mês que vem: a Geladeira (parcela 3/10) já lançada + os recorrentes do seed. */
async function openPanel(): Promise<{ h: AppHarness; panel: HTMLElement }> {
  setMedia(DESKTOP, true);
  setMedia(WIDE_HEADER, true);
  session.user = meSolo;
  addPurchase({
    description: 'Geladeira',
    installmentCents: 45_990,
    count: 10,
    firstDate: `${addMonths(thisMonth(), -1)}-05`,
    categoryId: CAT.housing,
  });
  const h = renderApp(`/?mes=${next}`);
  const region = await h.screen.findByRole('region', { name: 'Previsto do mês' });
  await h.user.click(
    await within(region).findByRole('button', { name: /^Fim do mês com os recorrentes/ }),
  );
  const panel = await h.screen.findByRole('dialog', { name: title(next) });
  await within(panel).findByRole('list', { name: /^Já lançado em / });
  return { h, panel };
}

describe('Previsto do mês — painel no app (editor por cima e volta)', () => {
  it('lançamento: abre o editor com "← Previsto do mês", que volta ao painel; fechar fecha tudo', async () => {
    const { h, panel } = await openPanel();
    await h.user.click(within(panel).getByRole('button', { name: /Geladeira/ }));
    const editor = await h.screen.findByRole('dialog', { name: 'Editar lançamento' });
    expect(currentHref(h.history)).toContain('previsto=true');
    await h.user.click(
      within(editor).getByRole('button', { name: 'Voltar para o previsto do mês' }),
    );
    const again = await h.screen.findByRole('dialog', { name: title(next) });
    expect(currentHref(h.history)).not.toContain('lancamento=');

    // Do editor, "Fechar" fecha tudo (sai também o `previsto`).
    await h.user.click(await within(again).findByRole('button', { name: /Geladeira/ }));
    const editor2 = await h.screen.findByRole('dialog', { name: 'Editar lançamento' });
    await h.user.click(within(editor2).getByRole('button', { name: 'Fechar' }));
    await waitFor(() => {
      expect(h.screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(currentHref(h.history)).not.toContain('previsto');
  });

  it('recorrente: abre "Editar recorrente" por cima, com a volta para o painel', async () => {
    const { h, panel } = await openPanel();
    await h.user.click(within(panel).getByRole('button', { name: /, Netflix, / }));
    const dialog = await h.screen.findByRole('dialog', { name: 'Editar recorrente' });
    expect(currentHref(h.history)).toContain('editarRecorrente=');
    expect(await within(dialog).findByDisplayValue('Netflix')).toBeInTheDocument();
    await h.user.click(
      within(dialog).getByRole('button', { name: 'Voltar para o previsto do mês' }),
    );
    expect(await h.screen.findByRole('dialog', { name: title(next) })).toBeInTheDocument();
    expect(currentHref(h.history)).not.toContain('editarRecorrente');
  });

  it('"Ver em Lançamentos": a lista do mês com "Próximas parcelas" já aberta (e o toggle segue)', async () => {
    const { h, panel } = await openPanel();
    await h.user.click(within(panel).getByRole('link', { name: 'Ver em Lançamentos' }));
    await waitFor(() => {
      expect(h.history.location.pathname).toBe('/lancamentos');
    });
    expect(currentHref(h.history)).toContain('proximos=aberto');
    expect(currentHref(h.history)).toContain(`mes=${next}`);
    const summary = await h.screen.findByText(/^Próxim(as parcelas|os lançamentos)$/, {
      selector: 'summary span',
    });
    const details = summary.closest('details');
    expect(details).toHaveAttribute('open');
    await h.user.click(summary);
    expect(details).not.toHaveAttribute('open');
    await h.user.click(summary);
    expect(details).toHaveAttribute('open');
  });

  it('sem `proximos`, a seção começa fechada', async () => {
    setMedia(DESKTOP, true);
    session.user = meSolo;
    addPurchase({
      description: 'Geladeira',
      installmentCents: 45_990,
      count: 10,
      firstDate: `${addMonths(thisMonth(), -1)}-05`,
      categoryId: CAT.housing,
    });
    const h = renderApp(`/lancamentos?mes=${next}`);
    const summary = await h.screen.findByText(/^Próxim(as parcelas|os lançamentos)$/, {
      selector: 'summary span',
    });
    expect(summary.closest('details')).not.toHaveAttribute('open');
  });
});
