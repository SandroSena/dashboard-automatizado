import { waitFor, within } from '@testing-library/react';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { HOUSEHOLD_ID, LAURA_ID, meCouple, meSolo, SANDRO_ID, session } from '@/test/api-mocks';
import { fake, showHighlights, thisMonth, today } from '@/test/fake-api';
import { addMonths, formatMonthName } from '@/lib/format';
import { setMedia } from '@/test/match-media';
import { currentHref, renderApp } from '@/test/render-app';
import { plain } from '@/test/text';

// Dia fixo no meio do mês: os textos do ritmo e os dias do mês não podem depender do dia em que
// a suíte roda (no dia 1º não há "ontem" no mês e antes do dia 5 a API não estima o ritmo).
vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-18T15:00:00-03:00') });
session.reset();
afterAll(() => {
  vi.useRealTimers();
});

const DESKTOP = '(min-width: 64rem)';

const balanceText = async (h: ReturnType<typeof renderApp>) =>
  plain((await h.screen.findByTestId('balance-sentence')).textContent);

describe('Espaço do casal', () => {
  it('saldo do ponto de vista de quem vê, KPIs por pessoa com cor + nome', async () => {
    session.user = meCouple;
    const h = renderApp('/?escopo=casal');
    expect(await balanceText(h)).toBe('Laura deve R$ 378,65 para você');
    // O valor vai em negrito na cor do texto — nunca na cor de destaque (parecia a de um membro).
    const amount = h.screen.getByTestId('balance-amount');
    expect(amount.tagName).toBe('STRONG');
    // Número grande (MoneyFigure): "R$" e centavos menores; o valor exato vem da API.
    expect(amount.querySelector('[data-cents]')).toHaveAttribute('data-cents', '37865');
    expect(amount).toHaveClass('text-text', 'font-semibold');
    // Rótulo do ponto de vista de quem vê, com o avatar da Laura.
    expect(h.screen.getByText('Laura deve para você')).toBeVisible();
    expect(amount.className).not.toMatch(/\btext-accent\b/);
    const kpis = h.screen.getByLabelText('Gastos do casal');
    await waitFor(() => {
      expect(plain(kpis.textContent)).toContain('Você pagou');
    });
    expect(plain(kpis.textContent)).toContain('Laura pagou');
    expect(plain(kpis.textContent)).toContain('R$ 1.594,70');
    expect(plain(kpis.textContent)).toMatch(/80,0% do total/);
  });

  it('nome longo do par: rótulos compactos só com o primeiro nome (auditoria M6)', async () => {
    const longName = 'Maria Aparecida dos Santos Cavalcanti de Albuquerque';
    session.user = {
      ...meCouple,
      households: meCouple.households.map((hh) => ({
        ...hh,
        members: hh.members.map((m) =>
          m.userId === LAURA_ID ? { ...m, displayName: longName } : m,
        ),
      })),
    };
    const h = renderApp('/?escopo=casal');
    const kpis = await h.screen.findByLabelText('Gastos do casal');
    await waitFor(() => {
      expect(plain(kpis.textContent)).toContain('Maria pagou');
    });
    expect(plain(kpis.textContent)).not.toContain(`${longName} pagou`);
    // O nome completo continua à mão (dica) e na frase do acerto, onde cabe.
    expect(within(kpis).getByTitle(longName)).toHaveTextContent('Maria pagou');
    expect(await balanceText(h)).toContain(longName);
  });

  it('do lado da Laura: "Você deve R$ X para Sandro"', async () => {
    session.user = {
      ...meCouple,
      id: LAURA_ID,
      email: 'laura@exemplo.com',
      displayName: 'Laura',
      households: meCouple.households.map((hh) => ({
        ...hh,
        members: hh.members.map((m) => ({ ...m, isCurrentUser: m.userId === LAURA_ID })),
      })),
    };
    const h = renderApp('/?escopo=casal');
    expect(await balanceText(h)).toBe('Você deve R$ 378,65 para Sandro');
    // Do ponto de vista de quem vê, com o avatar de Sandro (1º membro, cor member-a).
    const label = h.screen.getByText('Você deve para Sandro');
    expect(label.querySelector('.bg-member-a')).toHaveTextContent('S');
    // "Quem pagou": cada parte com nome (nunca só cor) e a marca da metade.
    const paid = h.screen.getByRole('region', { name: /Quem pagou/ });
    await waitFor(() => {
      expect(plain(paid.textContent)).toContain('Sandro pagou');
    });
    expect(plain(paid.textContent)).toContain('Você pagou');
    expect(plain(paid.textContent)).toContain('metade');
    expect(plain(paid.textContent)).toContain('Seus gastos pessoais continuam só seus.');
  });

  it('registrar acerto (sugestão do saldo) zera e lista o acerto', async () => {
    setMedia(DESKTOP, true);
    session.user = meCouple;
    const h = renderApp('/?escopo=casal');
    await balanceText(h);
    await h.user.click(h.screen.getByRole('button', { name: 'Registrar acerto' }));
    const dialog = await h.screen.findByRole('dialog', { name: 'Registrar acerto' });
    expect(within(dialog).getByRole('radio', { name: 'Laura' })).toBeChecked();
    expect(within(dialog).getByLabelText('Valor')).toHaveValue('378,65');
    expect(within(dialog).getByLabelText('Data')).toHaveValue(today());
    await h.user.click(within(dialog).getByRole('button', { name: 'Registrar acerto' }));
    await waitFor(async () => {
      expect(await balanceText(h)).toBe('Vocês estão quites');
    });
    // Quites: o rótulo visível diz isso e o número grande vai a zero.
    expect(h.screen.getByText('Vocês estão quites', { selector: 'p[aria-hidden]' })).toBeVisible();
    expect(h.screen.getByTestId('balance-amount').querySelector('[data-cents]')).toHaveAttribute(
      'data-cents',
      '0',
    );
    expect(fake.settlements.at(-1)).toMatchObject({
      fromUserId: LAURA_ID,
      toUserId: SANDRO_ID,
      amountCents: 37865,
    });
    const acertos = h.screen.getByRole('region', { name: 'Acertos' });
    expect(within(acertos).getAllByText(/Laura pagou você/).length).toBe(2);
  });

  it('"ver despesas" de uma pessoa lista só o que ela pagou', async () => {
    session.user = meCouple;
    const h = renderApp('/?escopo=casal');
    await h.screen.findAllByText('ver despesas');
    await h.user.click(h.screen.getByRole('button', { name: /ver despesas.*Laura/ }));
    const dialog = await h.screen.findByRole('dialog', { name: 'O que Laura pagou' });
    const list = await within(dialog).findByRole('list', { name: 'Despesas pagas por Laura' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    expect(list).toHaveTextContent('Mercado Extra');
  });

  it('1º mês do casal: "Quem pagou" vira semana a semana (Fase 7), com as cores e nomes', async () => {
    session.user = meCouple;
    const h = renderApp('/?escopo=casal');
    const fig = await h.screen.findByRole('figure', { name: 'Quem pagou, semana a semana' });
    expect(h.screen.queryByRole('figure', { name: 'Quem pagou, mês a mês' })).toBeNull();
    expect(await within(fig).findByTestId('weeks-chart')).toBeInTheDocument();
    expect(within(fig).getAllByText('Você').length).toBeGreaterThan(0);
    expect(within(fig).getAllByText('Laura').length).toBeGreaterThan(0);
    // "ver tabela": uma linha por semana do mês, com quanto cada um pagou.
    await h.user.click(within(fig).getByRole('button', { name: 'ver tabela' }));
    const table = within(fig).getByRole('table');
    expect(within(table).getByRole('columnheader', { name: 'Você' })).toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: 'Laura' })).toBeInTheDocument();
    // 1ª semana: Condomínio + Cinema (você) e Mercado Extra (Laura).
    expect(plain(table.textContent)).toContain('R$ 1.276,00');
    expect(plain(table.textContent)).toContain('R$ 318,70');
  });

  it('com mês anterior, "Quem pagou" volta a ser mês a mês', async () => {
    const first = fake.transactions.find((t) => t.context === 'household');
    if (!first) throw new Error('seed');
    fake.transactions.push({
      ...first,
      id: '0193a000-0000-7000-8000-9900000000a1',
      occurredOn: `${addMonths(thisMonth(), -1)}-10`,
    });
    session.user = meCouple;
    const h = renderApp('/?escopo=casal');
    expect(await h.screen.findByRole('figure', { name: 'Quem pagou, mês a mês' })).toBeVisible();
    expect(h.screen.queryByRole('figure', { name: 'Quem pagou, semana a semana' })).toBeNull();
  });

  it('filtros de período e categoria vão para a URL', async () => {
    session.user = meCouple;
    const h = renderApp('/?escopo=casal');
    await h.user.click(await h.screen.findByRole('combobox', { name: 'Período' }));
    await h.user.click(await h.screen.findByRole('option', { name: 'Últimos 3 meses' }));
    await waitFor(() => {
      expect(currentHref(h.history)).toBe('/?escopo=casal&periodo=3');
    });
  });

  it('sair com saldo pendente: botão bloqueado com o motivo e atalho para o acerto', async () => {
    setMedia(DESKTOP, true);
    session.user = meCouple;
    const h = renderApp('/?escopo=casal');
    await balanceText(h);
    const leave = h.screen.getByRole('button', { name: 'Sair do casal' });
    expect(leave).toHaveAttribute('aria-disabled', 'true');
    expect(leave).toHaveAccessibleDescription(
      /Para sair, o saldo precisa estar zerado\. Laura deve R\$\s378,65 para você/,
    );
    await h.user.click(leave);
    expect(h.screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    await h.user.click(h.screen.getByRole('button', { name: /^Registrar acerto de R\$\s378,65$/ }));
    const dialog = await h.screen.findByRole('dialog', { name: 'Registrar acerto' });
    expect(within(dialog).getByLabelText('Valor')).toHaveValue('378,65');
    expect(within(dialog).getByRole('radio', { name: 'Laura' })).toBeChecked();
  });

  it('sair com saldo zerado volta para o pessoal', async () => {
    fake.settlements.push({
      id: '0193a000-0000-7000-8000-d00000000099',
      householdId: HOUSEHOLD_ID,
      fromUserId: LAURA_ID,
      toUserId: SANDRO_ID,
      amountCents: 37865,
      settledOn: today(),
      note: null,
      createdByUserId: LAURA_ID,
    });
    session.user = meCouple;
    const h = renderApp('/?escopo=casal');
    expect(await balanceText(h)).toBe('Vocês estão quites');
    await h.user.click(h.screen.getByRole('button', { name: 'Sair do casal' }));
    const confirm = await h.screen.findByRole('alertdialog', { name: 'Sair do casal?' });
    await h.user.click(within(confirm).getByRole('button', { name: 'Sair do casal' }));
    await waitFor(() => {
      expect(currentHref(h.history)).toBe('/');
    });
    expect(await h.screen.findByText('Você saiu do casal')).toBeInTheDocument();
  });

  it('ex-membro aparece rotulado', async () => {
    session.user = {
      ...meCouple,
      households: meCouple.households.map((hh) => ({
        ...hh,
        members: hh.members.map((m) =>
          m.userId === LAURA_ID ? { ...m, former: true, leftAt: '2026-11-10T12:00:00.000Z' } : m,
        ),
      })),
    };
    const h = renderApp('/?escopo=casal');
    const members = await h.screen.findByRole('region', { name: 'Membros' });
    expect(within(members).getByText('ex-membro')).toBeVisible();
    // Só um membro ativo: o convite aparece.
    expect(
      h.screen.getAllByRole('button', { name: 'Gerar link de convite' }).length,
    ).toBeGreaterThan(0);
  });
});

describe('Criar casal e convidar', () => {
  it('sem casal: /casal cria e leva ao espaço com o convite', async () => {
    session.user = meSolo;
    const h = renderApp('/casal');
    await h.screen.findByRole('heading', { level: 1, name: 'Dividam as despesas da casa' });
    await h.user.click(h.screen.getByRole('button', { name: 'Criar o casal' }));
    await waitFor(() => {
      expect(currentHref(h.history)).toBe('/?escopo=casal');
    });
    await h.screen.findByRole('heading', { name: 'Convide quem vai dividir com você' });
    await h.user.click(h.screen.getByRole('button', { name: 'Gerar link de convite' }));
    const field = await h.screen.findByRole('textbox', { name: 'Link de convite' });
    expect((field as HTMLInputElement).value).toMatch(/\/convite#convite-/);
    expect(h.screen.getByText(/não aparece de novo/)).toBeInTheDocument();
  });

  it('com casal, /casal redireciona para o espaço', async () => {
    session.user = meCouple;
    const h = renderApp('/casal');
    await h.screen.findByRole('heading', { level: 1, name: 'Espaço do casal' });
    expect(currentHref(h.history)).toBe('/?escopo=casal');
  });

  it('menu da conta: "Espaço do casal" e "Tokens do Claude" voltaram', async () => {
    setMedia(DESKTOP, true);
    session.user = meSolo;
    const h = renderApp('/');
    await h.user.click(await h.screen.findByRole('button', { name: 'Conta de Sandro' }));
    const menu = await h.screen.findByRole('menu');
    expect(
      within(menu).getByRole('menuitem', { name: /Tokens do Claude e conectores.*2 ativos/ }),
    ).toBeVisible();
    await h.user.click(within(menu).getByRole('menuitem', { name: /Espaço do casal/ }));
    await waitFor(() => {
      expect(h.history.location.pathname).toBe('/casal');
    });
  });
});

describe('Mês em foco no casal (Fase 7)', () => {
  it('Ritmo, Dias e Destaques do casal só com despesas do casal', async () => {
    showHighlights(HOUSEHOLD_ID);
    setMedia(DESKTOP, true);
    session.user = meCouple;
    const h = renderApp('/?escopo=casal');
    const pace = await h.screen.findByRole('figure', { name: 'Ritmo do casal' });
    expect(await within(pace).findByTestId('month-pace-chart')).toBeInTheDocument();
    // O casal não tem receita: sem a linha do que entrou (nem régua do mês).
    expect(within(pace).queryByText('O que entrou')).toBeNull();
    expect(h.screen.queryByTestId('month-ruler')).toBeNull();
    expect(within(pace).getAllByText('Gasto do casal, somado dia a dia').length).toBeGreaterThan(0);

    const days = h.screen.getByRole('figure', { name: 'Dias do casal' });
    const grid = await within(days).findByRole('grid', {
      name: `Gasto por dia em ${formatMonthName(thisMonth())}`,
    });
    expect(
      within(grid).getByRole('button', { name: /^1 de \S+, .*R\$\s1\.180,00.*o maior do mês$/ }),
    ).toBeInTheDocument();
    expect(plain(days.textContent)).toContain('(Condomínio)');

    const highlights = h.screen.getByRole('region', { name: 'Destaques do casal' });
    expect(await within(highlights).findByText('Maior despesa')).toBeVisible();
    const text = plain(highlights.textContent);
    expect(text).toContain('Condomínio');
    expect(text).toContain('você pagou');
    expect(text).toContain('do casal');
    // Privacidade: nada pessoal de ninguém (o Aluguel é pessoal do Sandro).
    expect(text).not.toContain('Aluguel');

    const kpis = h.screen.getByLabelText('Gastos do casal');
    await waitFor(() => {
      expect(plain(kpis.textContent)).toMatch(/3 despesas · R\$ [\d.,]+ por dia/);
    });
  });

  it('tocar num dia abre a lista daquele dia, com quem pagou', async () => {
    setMedia(DESKTOP, true);
    session.user = meCouple;
    const h = renderApp('/?escopo=casal');
    const days = await h.screen.findByRole('figure', { name: 'Dias do casal' });
    const grid = await within(days).findByRole('grid');
    await h.user.click(within(grid).getByRole('button', { name: /^1 de \S+,/ }));
    const dialog = await h.screen.findByRole('dialog', { name: /, 1 de / });
    expect(await within(dialog).findByText('Condomínio')).toBeVisible();
    expect(plain(dialog.textContent)).toContain('você pagou');
    expect(plain(dialog.textContent)).not.toContain('Aluguel');
  });
});
