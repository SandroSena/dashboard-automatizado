import { waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { meSolo, session } from '@/test/api-mocks';
import { CAT, fake, thisMonth } from '@/test/fake-api';
import { renderApp } from '@/test/render-app';

describe('Orçamentos', () => {
  it('mostra o progresso com a faixa da API e define um orçamento novo', async () => {
    session.user = meSolo;
    const h = renderApp('/orcamentos');
    const budgeted = await h.screen.findByRole('region', { name: 'Com orçamento' });
    expect(
      await within(budgeted).findByRole('progressbar', { name: 'Restaurantes' }),
    ).toHaveAttribute('aria-valuetext', expect.stringContaining('passou do orçamento'));
    const without = h.screen.getByRole('region', { name: 'Sem orçamento' });
    await h.user.click(within(without).getByRole('button', { name: 'Definir orçamento de Lazer' }));
    const field = await h.screen.findByLabelText('Orçamento de Lazer');
    await h.user.type(field, '250');
    await h.user.click(h.screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => {
      expect(fake.budgets.find((b) => b.category.id === CAT.leisure)).toMatchObject({
        amountCents: 25000,
        month: thisMonth(),
      });
    });
    expect(await within(budgeted).findByText('Lazer')).toBeVisible();
  });

  it('§16: na lista, categoria que repetiria cor fica vazada (Pets = cor de Lazer)', async () => {
    session.user = meSolo;
    const h = renderApp('/orcamentos');
    const without = await h.screen.findByRole('region', { name: 'Sem orçamento' });
    const lazer = await within(without).findByText('Lazer');
    const pets = within(without).getByText('Pets');
    expect(lazer.parentElement?.querySelector('[data-mark]')).toHaveAttribute(
      'data-mark',
      'chart-6',
    );
    expect(pets.parentElement?.querySelector('[data-mark]')).toHaveAttribute('data-mark', 'other');
    // A seção já diz "Sem orçamento": cada linha só tem a ação.
    expect(within(without).queryByText('sem orçamento')).not.toBeInTheDocument();
  });

  it('valor inválido não envia', async () => {
    session.user = meSolo;
    const h = renderApp('/orcamentos');
    await h.user.click(await h.screen.findByRole('button', { name: 'Definir orçamento de Saúde' }));
    await h.user.type(await h.screen.findByLabelText('Orçamento de Saúde'), '0');
    await h.user.click(h.screen.getByRole('button', { name: 'Salvar' }));
    expect(await h.screen.findByText('Digite um valor maior que zero, como 700,00.')).toBeVisible();
    expect(fake.budgets.some((b) => b.category.id === CAT.health)).toBe(false);
  });

  it('edita e remove (com confirmação)', async () => {
    session.user = meSolo;
    const h = renderApp('/orcamentos');
    await h.user.click(
      await h.screen.findByRole('button', { name: 'Editar orçamento de Mercado' }),
    );
    const field = await h.screen.findByLabelText('Orçamento de Mercado');
    expect(field).toHaveValue('1.500,00');
    await h.user.clear(field);
    await h.user.type(field, '1.800');
    await h.user.click(h.screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => {
      expect(fake.budgets.find((b) => b.category.id === CAT.groceries)?.amountCents).toBe(180000);
    });
    await h.user.click(h.screen.getByRole('button', { name: 'Remover orçamento de Mercado' }));
    const confirm = await h.screen.findByRole('alertdialog');
    await h.user.click(within(confirm).getByRole('button', { name: 'Remover' }));
    await waitFor(() => {
      expect(fake.budgets.some((b) => b.category.id === CAT.groceries)).toBe(false);
    });
  });
});
