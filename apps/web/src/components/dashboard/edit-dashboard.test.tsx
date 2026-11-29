import { waitFor, within } from '@testing-library/react';
import { http } from 'msw';
import { describe, expect, it } from 'vitest';
import { findRequest, meCouple, meSolo, problem, server, session } from '@/test/api-mocks';
import { fake } from '@/test/fake-api';
import { setMedia } from '@/test/match-media';
import { renderApp, type AppHarness } from '@/test/render-app';
import { plain } from '@/test/text';

const DESKTOP = '(min-width: 64rem)';
const TABLET = '(min-width: 40rem)';

const desktop = () => {
  setMedia(DESKTOP, true);
  setMedia(TABLET, true);
};

/** Ordem dos blocos na grade (fora da edição). */
const viewOrder = async (h: AppHarness) => {
  const grid = await h.screen.findByTestId('dashboard-grid');
  return Array.from(grid.querySelectorAll(':scope > [data-block]')).map((el) =>
    el.getAttribute('data-block'),
  );
};

/** Ordem dos blocos na lista do modo edição. */
const editOrder = (h: AppHarness) =>
  Array.from(
    h.screen
      .getByRole('list', { name: 'Blocos do painel' })
      .querySelectorAll(':scope > li[data-block]'),
  ).map((el) => el.getAttribute('data-block'));

/**
 * Visíveis no padrão (revisto em 2026-11-29); Destaques, Fluxo de caixa e Maiores gastos começam
 * ocultos.
 */
const PERSONAL_DEFAULT = [
  'summary',
  'month-pace',
  'spending-by-category',
  'budget-vs-actual',
  'recurring-forecast',
  'month-days',
  'recent-transactions',
  'spending-by-bank',
  'evolution',
  'upcoming-installments',
];

/** Layout salvo antes da Fase 7 (o padrão da Fase 5), sem os blocos novos. */
const PHASE5_LAYOUT = [
  'summary',
  'evolution',
  'spending-by-category',
  'cash-flow',
  'top-expenses',
  'budget-vs-actual',
  'upcoming-installments',
];

async function openEditor(h: AppHarness) {
  await h.screen.findByTestId('dashboard-grid');
  await h.user.click(h.screen.getByRole('button', { name: 'Editar painel' }));
  await h.screen.findByRole('heading', { level: 1, name: 'Editar painel' });
}

describe('Editar painel (pessoal, desktop)', () => {
  it('padrão: Previsto do mês ao lado do Orçamento e Próximas parcelas no fim', async () => {
    desktop();
    session.user = meSolo;
    const h = renderApp('/');
    expect(await viewOrder(h)).toEqual(PERSONAL_DEFAULT);
    const block = h.screen.getByRole('region', { name: 'Próximas parcelas' });
    // Pequeno, na última linha, ao lado da Evolução mensal.
    const list = await within(block).findByRole('list', { name: 'Próximas parcelas' });
    expect(within(list).getAllByText(/parcela 4 de 10/)).not.toHaveLength(0);
    expect(h.screen.getByRole('region', { name: 'Previsto do mês' })).toBeInTheDocument();
    expect(plain(block.textContent)).toContain('R$ 312,90 em 1 parcela');
    expect(plain(block.textContent)).toContain('Ao todo, R$ 2.190,30 ainda a pagar');
  });

  it('entra na edição com foco no título; reordena pelos botões e salva', async () => {
    desktop();
    session.user = meSolo;
    const h = renderApp('/');
    await openEditor(h);
    expect(h.screen.getByRole('heading', { level: 1, name: 'Editar painel' })).toHaveFocus();

    await h.user.click(h.screen.getByRole('button', { name: 'Descer Ritmo do mês' }));
    expect(editOrder(h).slice(0, 3)).toEqual(['summary', 'spending-by-category', 'month-pace']);
    expect(h.screen.getByText('Mudanças ainda não salvas')).toBeInTheDocument();
    expect(
      h.screen.getByText('Ritmo do mês desceu para a posição 3 de 10.', { exact: false }),
    ).toBeInTheDocument();
    // O foco continua no controle usado.
    expect(h.screen.getByRole('button', { name: 'Descer Ritmo do mês' })).toHaveFocus();

    // Nada foi gravado antes de salvar.
    expect(fake.layouts.size).toBe(0);
    await h.user.click(h.screen.getByRole('button', { name: 'Salvar painel' }));
    expect(await h.screen.findByText('Painel salvo.')).toBeInTheDocument();
    expect(
      fake.layouts
        .get('personal')
        ?.layout.widgets.slice(0, 3)
        .map((w) => w.id),
    ).toEqual(['summary', 'spending-by-category', 'month-pace']);
    expect((await viewOrder(h)).slice(0, 3)).toEqual([
      'summary',
      'spending-by-category',
      'month-pace',
    ]);
    await waitFor(() => {
      expect(h.screen.getByRole('button', { name: 'Editar painel' })).toHaveFocus();
    });
  });

  it('teclado na alça: Espaço pega, setas movem, Espaço solta; Esc desfaz', async () => {
    desktop();
    session.user = meSolo;
    const h = renderApp('/');
    await openEditor(h);
    const handle = h.screen.getByRole('button', { name: 'Mover Próximas parcelas' });
    handle.focus();
    await h.user.keyboard(' ');
    expect(h.screen.getByRole('button', { name: 'Mover Próximas parcelas' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await h.user.keyboard('{ArrowUp}{ArrowUp}{ArrowUp}{ArrowUp}');
    expect(editOrder(h).indexOf('upcoming-installments')).toBe(5);
    expect(
      h.screen.getByText(/Próximas parcelas, movido para a posição 6 de 10\. Espaço solta/),
    ).toBeInTheDocument();
    expect(h.screen.getByRole('button', { name: 'Mover Próximas parcelas' })).toHaveFocus();
    await h.user.keyboard(' ');
    expect(h.screen.getByRole('button', { name: 'Mover Próximas parcelas' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );

    // Pega de novo, move e cancela com Esc: volta para onde estava.
    await h.user.keyboard(' {ArrowDown}{ArrowDown}');
    expect(editOrder(h).indexOf('upcoming-installments')).toBe(7);
    await h.user.keyboard('{Escape}');
    expect(editOrder(h).indexOf('upcoming-installments')).toBe(5);
    expect(h.screen.getByText(/Movimento cancelado/)).toBeInTheDocument();
  });

  it('ocultar vai para a gaveta e "Mostrar" devolve ao fim; largura muda na hora', async () => {
    desktop();
    session.user = meSolo;
    const h = renderApp('/');
    await openEditor(h);
    // No padrão, Destaques, Fluxo de caixa e Maiores gastos já começam na gaveta (catálogo).
    const drawer = h.screen.getByRole('region', { name: 'Blocos ocultos (3)' });
    expect(within(drawer).getByRole('button', { name: 'Mostrar Destaques' })).toBeVisible();
    expect(within(drawer).getByRole('button', { name: 'Mostrar Fluxo de caixa' })).toBeVisible();
    expect(within(drawer).getByRole('button', { name: 'Mostrar Maiores gastos' })).toBeVisible();

    await h.user.click(h.screen.getByRole('button', { name: 'Ocultar Dias do mês' }));
    expect(editOrder(h)).not.toContain('month-days');
    const filled = h.screen.getByRole('region', { name: 'Blocos ocultos (4)' });
    // O foco vai para o bloco seguinte.
    expect(h.screen.getByRole('button', { name: 'Mover Lançamentos recentes' })).toHaveFocus();

    await h.user.click(within(filled).getByRole('button', { name: 'Mostrar Dias do mês' }));
    expect(editOrder(h).at(-1)).toBe('month-days');

    // Ocultar o último visível leva o foco para "Mostrar {bloco}" na gaveta.
    for (const name of [
      'Resumo do mês',
      'Ritmo do mês',
      'Para onde foi o dinheiro',
      'Orçamento x realizado',
      'Previsto do mês',
      'Lançamentos recentes',
      'Gastos por banco',
      'Evolução mensal',
      'Próximas parcelas',
      'Dias do mês',
    ]) {
      await h.user.click(h.screen.getByRole('button', { name: `Ocultar ${name}` }));
    }
    expect(h.screen.getByRole('button', { name: 'Mostrar Dias do mês' })).toHaveFocus();
    await h.user.click(h.screen.getByRole('button', { name: 'Restaurar padrão' }));

    // Resumo só aceita a linha inteira (sem opções que não funcionam).
    expect(
      h.screen.queryByRole('radiogroup', { name: 'Largura de Resumo do mês' }),
    ).not.toBeInTheDocument();
    expect(h.screen.getByText('Sempre na linha inteira')).toBeInTheDocument();
    const parcelas = h.screen.getByRole('radiogroup', { name: 'Largura de Próximas parcelas' });
    expect(
      within(parcelas)
        .getAllByRole('radio')
        .map((r) => r.getAttribute('value')),
    ).toEqual(['sm', 'md']);
    const evolution = h.screen.getByRole('radiogroup', { name: 'Largura de Evolução mensal' });
    await h.user.click(within(evolution).getByRole('radio', { name: /Grande/ }));
    expect(within(evolution).getByRole('radio', { name: /Grande/ })).toBeChecked();
    expect(h.screen.getByText('Evolução mensal: largura Grande.')).toBeInTheDocument();
  });

  it('Restaurar padrão sem perguntar, com "Desfazer"', async () => {
    desktop();
    session.user = meSolo;
    const h = renderApp('/');
    await openEditor(h);
    await h.user.click(h.screen.getByRole('button', { name: 'Ocultar Orçamento x realizado' }));
    await h.user.click(h.screen.getByRole('button', { name: 'Restaurar padrão' }));
    expect(h.screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(editOrder(h)).toEqual(PERSONAL_DEFAULT);
    await h.user.click(await h.screen.findByRole('button', { name: 'Desfazer' }));
    expect(editOrder(h)).not.toContain('budget-vs-actual');
    expect(h.screen.getByRole('region', { name: 'Blocos ocultos (4)' })).toBeInTheDocument();
  });

  it('erro ao salvar mantém as mudanças e oferece "Tentar de novo"', async () => {
    desktop();
    session.user = meSolo;
    let fail = true;
    server.use(
      http.put('*/api/dashboard/layout', () =>
        fail ? problem(500, 'internal', 'Falha simulada') : undefined,
      ),
    );
    const h = renderApp('/');
    await openEditor(h);
    await h.user.click(h.screen.getByRole('button', { name: 'Ocultar Lançamentos recentes' }));
    await h.user.click(h.screen.getByRole('button', { name: 'Salvar painel' }));
    const alert = await h.screen.findByRole('alert');
    expect(plain(alert.textContent)).toContain('Não deu para salvar agora.');
    expect(editOrder(h)).not.toContain('recent-transactions');
    expect(h.screen.getByRole('heading', { level: 1, name: 'Editar painel' })).toBeInTheDocument();

    fail = false;
    await h.user.click(within(alert).getByRole('button', { name: 'Tentar de novo' }));
    expect(await h.screen.findByText('Painel salvo.')).toBeInTheDocument();
    expect(await viewOrder(h)).not.toContain('recent-transactions');
    expect(fake.layouts.get('personal')?.layout.widgets.at(-1)).toEqual({
      id: 'recent-transactions',
      visible: false,
      size: 'sm',
    });
  });

  it('Cancelar com mudanças pede confirmação; sem mudanças sai direto', async () => {
    desktop();
    session.user = meSolo;
    const h = renderApp('/');
    await openEditor(h);
    await h.user.click(h.screen.getByRole('button', { name: 'Cancelar' }));
    expect(h.screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(await h.screen.findByRole('heading', { level: 1, name: /, Sandro$/ })).toBeVisible();

    await openEditor(h);
    await h.user.click(h.screen.getByRole('button', { name: 'Ocultar Evolução mensal' }));
    await h.user.click(h.screen.getByRole('button', { name: 'Cancelar' }));
    const confirm = await h.screen.findByRole('alertdialog', { name: 'Descartar as mudanças?' });
    expect(plain(confirm.textContent)).toContain('Você ocultou 1.');
    await h.user.click(within(confirm).getByRole('button', { name: 'Continuar editando' }));
    expect(editOrder(h)).not.toContain('evolution');

    await h.user.click(h.screen.getByRole('button', { name: 'Cancelar' }));
    await h.user.click(
      within(
        await h.screen.findByRole('alertdialog', { name: 'Descartar as mudanças?' }),
      ).getByRole('button', { name: 'Descartar' }),
    );
    expect(await viewOrder(h)).toEqual(PERSONAL_DEFAULT);
    expect(fake.layouts.size).toBe(0);
  });

  it('layout salvo com ids faltando e desconhecidos; tudo oculto mostra o vazio', async () => {
    desktop();
    session.user = meSolo;
    fake.layouts.set('personal', {
      updatedAt: '2026-11-20T12:00:00.000Z',
      layout: {
        version: 1,
        widgets: [
          { id: 'cash-flow', visible: true, size: 'lg' },
          { id: 'bloco-antigo', visible: true },
          { id: 'summary', visible: false },
        ],
      },
    });
    const h = renderApp('/');
    // Os que faltam entram no fim, visíveis (inclusive os que o padrão deixa ocultos).
    expect(await viewOrder(h)).toEqual([
      'cash-flow',
      'month-pace',
      'spending-by-category',
      'budget-vs-actual',
      'recurring-forecast',
      'month-days',
      'recent-transactions',
      'spending-by-bank',
      'evolution',
      'upcoming-installments',
      'highlights',
      'top-expenses',
    ]);
    expect(h.screen.queryByLabelText('Resumo do mês')).not.toBeInTheDocument();

    fake.layouts.set('personal', {
      updatedAt: '2026-11-20T12:00:00.000Z',
      layout: {
        version: 1,
        widgets: [...PERSONAL_DEFAULT, 'highlights', 'cash-flow', 'top-expenses'].map((id) => ({
          id,
          visible: false,
        })),
      },
    });
    h.queryClient.clear();
    const again = renderApp('/');
    const empty = await again.screen.findByRole('heading', { name: 'Seu painel está vazio' });
    expect(empty).toBeVisible();
  });
});

describe('Atalho de Preferências', () => {
  it('"Editar painel" em Preferências abre a visão geral já em edição', async () => {
    desktop();
    session.user = meSolo;
    const h = renderApp('/preferencias');
    await h.user.click(await h.screen.findByRole('link', { name: 'Editar painel' }));
    expect(
      await h.screen.findByRole('heading', { level: 1, name: 'Editar painel' }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(h.history.location.search).toBe('');
    });
  });
});

describe('Tablet (640–1023 px)', () => {
  it('bloco de meia largura recebe o conteúdo Pequeno; linha inteira, o Médio', async () => {
    setMedia(TABLET, true);
    session.user = meSolo;
    // Próximas parcelas logo depois do Previsto do mês: os dois Pequenos dividem a linha.
    fake.layouts.set('personal', {
      updatedAt: '2026-11-20T12:00:00.000Z',
      layout: {
        version: 1,
        widgets: [
          'summary',
          'month-pace',
          'spending-by-category',
          'budget-vs-actual',
          'recurring-forecast',
          'upcoming-installments',
          'month-days',
          'recent-transactions',
          'spending-by-bank',
          'evolution',
        ].map((id) => ({ id, visible: true })),
      },
    });
    const h = renderApp('/');
    await h.screen.findByTestId('dashboard-grid');
    // Próximas parcelas (metade, ao lado do Previsto do mês): Pequeno, a lista sem a linha do tempo.
    const parcelas = h.screen.getByRole('region', { name: 'Próximas parcelas' });
    expect((await within(parcelas).findAllByText(/parcela \d+ de 10/)).length).toBeGreaterThan(0);
    expect(
      within(parcelas).queryByRole('list', { name: 'Próximas parcelas por mês' }),
    ).not.toBeInTheDocument();
    // Evolução mensal (linha inteira): Médio, com legenda.
    const evolution = h.screen.getByRole('figure', { name: 'Evolução mensal' });
    expect(await within(evolution).findAllByText('Recebido')).not.toHaveLength(0);

    // Na edição vale a largura escolhida: Ritmo do mês (Médio) ocupa a linha → Médio.
    await h.user.click(h.screen.getByRole('button', { name: 'Editar painel' }));
    await h.screen.findByRole('heading', { level: 1, name: 'Editar painel' });
    const editing = h.screen
      .getByRole('list', { name: 'Blocos do painel' })
      .querySelector('li[data-block="month-pace"]');
    expect(editing?.textContent).toMatch(/Quanto já saiu, somado dia a dia/);
  });

  it('largura que não muda nada no tablet avisa que a diferença aparece no computador', async () => {
    setMedia(TABLET, true);
    session.user = meSolo;
    const h = renderApp('/');
    await openEditor(h);
    // Pequeno ocupa metade no tablet: muda algo, sem aviso.
    expect(
      h.screen.getByRole('radiogroup', { name: 'Largura de Próximas parcelas' }),
    ).not.toHaveAccessibleDescription();
    // Médio e Grande ocupam a linha toda no tablet.
    expect(
      h.screen.getByRole('radiogroup', { name: 'Largura de Ritmo do mês' }),
    ).toHaveAccessibleDescription(
      'Médio e Grande ficam iguais nesta tela; a diferença aparece no computador.',
    );
  });

  it('casal no tablet: Metade e Inteira iguais, com o aviso', async () => {
    setMedia(TABLET, true);
    session.user = meCouple;
    const h = renderApp('/?escopo=casal');
    await h.screen.findByTestId('balance-sentence');
    await h.user.click(await h.screen.findByRole('button', { name: 'Editar painel' }));
    await h.screen.findByRole('heading', { level: 1, name: 'Editar painel do casal' });
    expect(
      h.screen.getByRole('radiogroup', { name: 'Largura de Acertos' }),
    ).toHaveAccessibleDescription(
      'Metade e Inteira ficam iguais nesta tela; a diferença aparece no computador.',
    );
  });
});

describe('Dica de primeiro uso', () => {
  it('aparece uma vez; "Agora não" guarda na conta e devolve o foco', async () => {
    desktop();
    session.user = { ...meSolo, dashboardHintDismissedAt: null };
    const h = renderApp('/');
    const hint = await h.screen.findByRole('dialog', { name: 'Monte o painel do seu jeito' });
    await h.user.click(within(hint).getByRole('button', { name: 'Agora não' }));
    await waitFor(() => {
      expect(
        h.screen.queryByRole('dialog', { name: 'Monte o painel do seu jeito' }),
      ).not.toBeInTheDocument();
    });
    expect(findRequest('PATCH', '/api/me')?.body).toEqual({ dashboardHintDismissed: true });
    expect(session.user).toMatchObject({ dashboardHintDismissedAt: expect.any(String) as unknown });
    expect(h.screen.getByRole('button', { name: 'Editar painel' })).toHaveFocus();
  });

  it('"Experimentar" abre a edição', async () => {
    desktop();
    session.user = { ...meSolo, dashboardHintDismissedAt: null };
    const h = renderApp('/');
    const hint = await h.screen.findByRole('dialog', { name: 'Monte o painel do seu jeito' });
    await h.user.click(within(hint).getByRole('button', { name: 'Experimentar' }));
    expect(
      await h.screen.findByRole('heading', { level: 1, name: 'Editar painel' }),
    ).toBeInTheDocument();
  });

  it('já dispensada: não aparece', async () => {
    desktop();
    session.user = meSolo;
    const h = renderApp('/');
    await h.screen.findByTestId('dashboard-grid');
    expect(
      h.screen.queryByRole('dialog', { name: 'Monte o painel do seu jeito' }),
    ).not.toBeInTheDocument();
  });
});

describe('Editar painel no celular (< 640px)', () => {
  it('lista em tela cheia com Subir/Descer/Ocultar e barra Cancelar/Salvar', async () => {
    session.user = meSolo;
    const h = renderApp('/');
    await h.screen.findByTestId('dashboard-grid');
    await h.user.click(h.screen.getByRole('button', { name: 'Editar painel' }));
    const sheet = await h.screen.findByRole('dialog', { name: 'Editar painel' });
    expect(within(sheet).getByRole('heading', { name: 'No painel (10)' })).toBeInTheDocument();
    await h.user.click(within(sheet).getByRole('button', { name: 'Subir Orçamento x realizado' }));
    expect(
      within(sheet).getByText('Orçamento x realizado subiu para a posição 3 de 10.'),
    ).toBeInTheDocument();
    await h.user.click(within(sheet).getByRole('button', { name: 'Ocultar Lançamentos recentes' }));
    expect(within(sheet).getByRole('heading', { name: 'Blocos ocultos (4)' })).toBeInTheDocument();
    await h.user.click(within(sheet).getByRole('button', { name: 'Salvar painel' }));
    await waitFor(() => {
      expect(h.screen.queryByRole('dialog', { name: 'Editar painel' })).not.toBeInTheDocument();
    });
    expect(fake.layouts.get('personal')?.layout.widgets.map((w) => w.id)).toEqual([
      'summary',
      'month-pace',
      'budget-vs-actual',
      'spending-by-category',
      'recurring-forecast',
      'month-days',
      'spending-by-bank',
      'evolution',
      'upcoming-installments',
      'highlights',
      'cash-flow',
      'top-expenses',
      'recent-transactions',
    ]);
  });
});

describe('Editar painel do casal', () => {
  it('saldo fixo no topo (sem ocultar), só Metade/Inteira e aviso de que é só seu', async () => {
    desktop();
    session.user = meCouple;
    const h = renderApp('/?escopo=casal');
    await h.screen.findByTestId('balance-sentence');
    await h.user.click(await h.screen.findByRole('button', { name: 'Editar painel' }));
    expect(
      await h.screen.findByRole('heading', { level: 1, name: 'Editar painel do casal' }),
    ).toBeInTheDocument();
    expect(
      h.screen.getByText(/Esta arrumação é só sua: o painel de Laura continua como está/),
    ).toBeInTheDocument();
    expect(h.screen.getByText('Fixo — sempre aparece aqui')).toBeInTheDocument();
    expect(h.screen.queryByRole('button', { name: /Ocultar Saldo do acerto/ })).toBeNull();
    expect(editOrder(h)).toEqual([
      'household-summary',
      'household-pace',
      'household-by-category',
      'recent-household-expenses',
      'household-days',
      'household-recurring-forecast',
      'settlements',
      'paid-by-month',
    ]);
    const sizes = h.screen.getByRole('radiogroup', { name: 'Largura de Acertos' });
    expect(
      within(sizes)
        .getAllByRole('radio')
        .map((r) => r.closest('label')?.textContent),
    ).toEqual(['Metade', 'Inteira']);
    // No computador a largura muda a tela: sem o aviso do tablet.
    expect(sizes).not.toHaveAccessibleDescription();
    // Membros e "Sair do casal" continuam fixos no fim.
    expect(h.screen.getByRole('button', { name: /Sair do casal/ })).toBeInTheDocument();
    // Saldo, Membros e "Sair do casal" ficam inertes na edição (nada de acerto no meio do rascunho).
    for (const name of [/^Registrar acerto/, /Sair do casal/]) {
      for (const button of h.screen.getAllByRole('button', { name })) {
        expect(button.closest('[inert]')).not.toBeNull();
      }
    }
    // (jsdom não aplica `inert` ao Tab; o percurso real de Tab está no E2E editar-painel.)

    await h.user.click(within(sizes).getByRole('radio', { name: /Inteira/ }));
    await h.user.click(h.screen.getByRole('button', { name: 'Salvar painel' }));
    await h.screen.findByText('Painel salvo.');
    const saved = fake.layouts.get(`household:${meCouple.households[0]?.id ?? ''}`);
    expect(saved?.layout.widgets.find((w) => w.id === 'settlements')?.size).toBe('lg');
    expect(fake.layouts.has('personal')).toBe(false);
    expect(await h.screen.findByTestId('balance-sentence')).toBeInTheDocument();
  });
});

describe('Blocos novos (Fase 7): selo "Novo" para quem já tinha arrumado o painel', () => {
  const savedBefore = () => {
    fake.layouts.set('personal', {
      updatedAt: '2026-11-20T12:00:00.000Z',
      layout: {
        version: 1,
        widgets: PHASE5_LAYOUT.map((id) => ({ id, visible: true })),
      },
    });
  };
  const NEW = [
    'month-pace',
    'recurring-forecast',
    'month-days',
    'recent-transactions',
    'spending-by-bank',
    'highlights',
  ];

  it('entram no fim, visíveis, com o selo; "Entendi" grava o painel e o selo some', async () => {
    desktop();
    session.user = meSolo;
    savedBefore();
    const h = renderApp('/');
    expect(await viewOrder(h)).toEqual([...PHASE5_LAYOUT, ...NEW]);
    const notice = await h.screen.findByTestId('new-blocks-notice');
    expect(plain(notice.textContent)).toContain(
      'Blocos novos no seu painel: Ritmo do mês, Previsto do mês, Dias do mês, Lançamentos recentes, Gastos por banco e Destaques.',
    );
    // Selo ao lado do título (fora dele: o nome do bloco não muda).
    const pace = h.screen.getByRole('figure', { name: 'Ritmo do mês' });
    expect(within(pace).getByText('Novo')).toBeVisible();
    const evolution = h.screen.getByRole('figure', { name: 'Evolução mensal' });
    expect(within(evolution).queryByText('Novo')).toBeNull();
    const grid = h.screen.getByTestId('dashboard-grid');
    expect(within(grid).getAllByText('Novo')).toHaveLength(NEW.length);

    await h.user.click(within(notice).getByRole('button', { name: 'Entendi' }));
    await waitFor(() => {
      expect(h.screen.queryByTestId('new-blocks-notice')).not.toBeInTheDocument();
    });
    expect(within(grid).queryAllByText('Novo')).toHaveLength(0);
    expect(fake.layouts.get('personal')?.layout.widgets.map((w) => w.id)).toEqual([
      ...PHASE5_LAYOUT,
      ...NEW,
    ]);
    expect(await viewOrder(h)).toEqual([...PHASE5_LAYOUT, ...NEW]);
  });

  it('no Editar painel o selo aparece no bloco; salvar sem mudar nada também grava', async () => {
    desktop();
    session.user = meSolo;
    savedBefore();
    const h = renderApp('/');
    await h.screen.findByTestId('new-blocks-notice');
    await openEditor(h);
    const list = h.screen.getByRole('list', { name: 'Blocos do painel' });
    expect(list.querySelector('li[data-block="month-days"]')?.textContent).toContain('Novo');
    expect(list.querySelector('li[data-block="evolution"]')?.textContent).not.toContain('Novo');
    await h.user.click(h.screen.getByRole('button', { name: 'Salvar painel' }));
    expect(await h.screen.findByText('Painel salvo.')).toBeInTheDocument();
    expect(fake.layouts.get('personal')?.layout.widgets).toHaveLength(13);
    await waitFor(() => {
      expect(h.screen.queryByTestId('new-blocks-notice')).not.toBeInTheDocument();
    });
  });

  it('layout nunca salvo: nada é "novo" (vale o padrão)', async () => {
    desktop();
    session.user = meSolo;
    const h = renderApp('/');
    await h.screen.findByTestId('dashboard-grid');
    expect(h.screen.queryByTestId('new-blocks-notice')).not.toBeInTheDocument();
    expect(h.screen.queryByText('Novo')).not.toBeInTheDocument();
  });
});
