import { waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HOUSEHOLD_ID, LAURA_ID, meCouple, meSolo, SANDRO_ID, session } from '@/test/api-mocks';
import { fake, today } from '@/test/fake-api';
import { setMedia } from '@/test/match-media';
import { currentHref, renderApp } from '@/test/render-app';
import { plain } from '@/test/text';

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
    expect(plain(amount.textContent)).toBe('R$ 378,65');
    expect(amount).toHaveClass('text-text', 'font-semibold');
    expect(amount.className).not.toMatch(/\btext-accent\b/);
    const kpis = h.screen.getByLabelText('Gastos do casal');
    await waitFor(() => {
      expect(plain(kpis.textContent)).toContain('Você pagou');
    });
    expect(plain(kpis.textContent)).toContain('Laura pagou');
    expect(plain(kpis.textContent)).toContain('R$ 1.594,70');
    expect(plain(kpis.textContent)).toMatch(/80,0% do total/);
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
    expect(fake.settlements.at(-1)).toMatchObject({
      fromUserId: LAURA_ID,
      toUserId: SANDRO_ID,
      amountCents: 37865,
    });
    const acertos = h.screen.getByRole('region', { name: 'Acertos' });
    expect(within(acertos).getAllByText(/Laura → você/).length).toBe(2);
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

  it('§16: "Quem pagou" começa no 1º mês com despesa; com um mês só, explica', async () => {
    session.user = meCouple;
    const h = renderApp('/?escopo=casal');
    const fig = await h.screen.findByRole('figure', { name: 'Quem pagou, mês a mês' });
    expect(
      await within(fig).findByRole('heading', {
        name: 'A evolução aparece a partir do segundo mês',
      }),
    ).toBeVisible();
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
    await h.screen.findByRole(
      'heading',
      { name: 'Convide quem vai dividir com você' },
      { timeout: 8000 },
    );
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
