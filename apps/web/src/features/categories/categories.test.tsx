import { waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { meSolo, session } from '@/test/api-mocks';
import { CAT, fake } from '@/test/fake-api';
import { currentHref, renderApp } from '@/test/render-app';

describe('Categorias', () => {
  it('cria categoria com cor e apelidos', async () => {
    session.user = meSolo;
    const h = renderApp('/categorias');
    await h.screen.findByText('Moradia');
    await h.user.click(h.screen.getByRole('button', { name: 'Nova categoria' }));
    const dialog = await h.screen.findByRole('dialog', { name: 'Nova categoria' });
    await h.user.type(within(dialog).getByRole('textbox', { name: 'Nome' }), 'Educação');
    await h.user.click(within(dialog).getByRole('radio', { name: 'Roxo' }));
    await h.user.type(
      within(dialog).getByRole('textbox', { name: /Apelidos/ }),
      'escola, curso, escola',
    );
    await h.user.click(within(dialog).getByRole('button', { name: 'Criar categoria' }));
    await waitFor(() => {
      expect(fake.categories.find((c) => c.name === 'Educação')).toMatchObject({
        colorIndex: 6,
        aliases: ['escola', 'curso'],
        kind: 'expense',
        context: 'personal',
      });
    });
    expect(await h.screen.findByText('Educação')).toBeVisible();
  });

  it('"Sem cor": nova categoria nasce neutra; dá para tirar a cor de uma existente', async () => {
    session.user = meSolo;
    const h = renderApp('/categorias');
    // Na lista, categoria sem cor (null) tem a bolinha neutra; com cor, a da paleta.
    const pets = await h.screen.findByText('Pets');
    expect(pets.closest('li')?.querySelector('[data-mark]')).toHaveAttribute('data-mark', 'other');
    const contas = h.screen.getByText('Contas da casa');
    expect(contas.closest('li')?.querySelector('[data-mark]')).toHaveAttribute(
      'data-mark',
      'chart-8',
    );

    await h.user.click(h.screen.getByRole('button', { name: 'Nova categoria' }));
    const dialog = await h.screen.findByRole('dialog', { name: 'Nova categoria' });
    const group = within(dialog).getByRole('group', { name: 'Cor nos gráficos' });
    expect(within(group).getAllByRole('radio')).toHaveLength(9);
    expect(within(group).getByRole('radio', { name: 'Sem cor' })).toBeChecked();
    await h.user.type(within(dialog).getByRole('textbox', { name: 'Nome' }), 'Doações');
    await h.user.click(within(dialog).getByRole('button', { name: 'Criar categoria' }));
    await waitFor(() => {
      expect(fake.categories.find((c) => c.name === 'Doações')).toMatchObject({
        colorIndex: null,
      });
    });

    await h.user.click(await h.screen.findByRole('button', { name: 'Editar Moradia' }));
    const edit = await h.screen.findByRole('dialog', { name: 'Editar categoria' });
    expect(within(edit).getByRole('radio', { name: 'Azul' })).toBeChecked();
    await h.user.click(within(edit).getByRole('radio', { name: 'Sem cor' }));
    await h.user.click(within(edit).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => {
      expect(fake.categories.find((c) => c.id === CAT.housing)?.colorIndex).toBeNull();
    });
  });

  it('renomeia (otimista) e arquiva/desarquiva', async () => {
    session.user = meSolo;
    const h = renderApp('/categorias');
    await h.user.click(await h.screen.findByRole('button', { name: 'Editar Pets' }));
    const dialog = await h.screen.findByRole('dialog', { name: 'Editar categoria' });
    const name = within(dialog).getByRole('textbox', { name: 'Nome' });
    await h.user.clear(name);
    await h.user.type(name, 'Bichos');
    await h.user.click(within(dialog).getByRole('button', { name: 'Salvar' }));
    expect(await h.screen.findByText('Bichos')).toBeVisible();
    await h.user.click(h.screen.getByRole('button', { name: 'Arquivar Bichos' }));
    await waitFor(() => {
      expect(fake.categories.find((c) => c.id === CAT.custom)?.archived).toBe(true);
    });
    await h.user.click(h.screen.getByRole('switch', { name: 'Mostrar arquivadas' }));
    await waitFor(() => {
      expect(currentHref(h.history)).toBe('/categorias?arquivadas=true');
    });
    const archived = await h.screen.findByRole('region', { name: /Arquivadas/ });
    await h.user.click(within(archived).getByRole('button', { name: 'Desarquivar Bichos' }));
    await waitFor(() => {
      expect(fake.categories.find((c) => c.id === CAT.custom)?.archived).toBe(false);
    });
  });

  it('só categorias criadas pelo usuário podem ser excluídas; com lançamentos, explica', async () => {
    session.user = meSolo;
    const h = renderApp('/categorias');
    await h.screen.findByText('Pets');
    expect(h.screen.queryByRole('button', { name: 'Excluir Moradia' })).not.toBeInTheDocument();
    const t = fake.transactions[0];
    if (!t) throw new Error('seed');
    fake.transactions.push({
      ...t,
      id: '0193a000-0000-7000-8000-900000000001',
      category: { ...t.category, id: CAT.custom },
    });
    await h.user.click(h.screen.getByRole('button', { name: 'Excluir Pets' }));
    const confirm = await h.screen.findByRole('alertdialog', { name: 'Excluir Pets?' });
    await h.user.click(within(confirm).getByRole('button', { name: 'Excluir' }));
    expect(await within(confirm).findByText(/Arquive em vez de excluir/)).toBeVisible();
    fake.transactions.pop();
    await h.user.click(within(confirm).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => {
      expect(fake.categories.some((c) => c.id === CAT.custom)).toBe(false);
    });
  });

  it('nome repetido volta como erro no campo (code category_name_taken)', async () => {
    session.user = meSolo;
    const h = renderApp('/categorias');
    await h.screen.findByText('Moradia');
    await h.user.click(h.screen.getByRole('button', { name: 'Nova categoria' }));
    const dialog = await h.screen.findByRole('dialog', { name: 'Nova categoria' });
    await h.user.type(within(dialog).getByRole('textbox', { name: 'Nome' }), 'Moradia');
    await h.user.click(within(dialog).getByRole('button', { name: 'Criar categoria' }));
    expect(await within(dialog).findByText('Já existe uma categoria com esse nome.')).toBeVisible();
  });

  it('receitas ficam em ?tipo=receita', async () => {
    session.user = meSolo;
    const h = renderApp('/categorias?tipo=receita');
    expect(await h.screen.findByText('Salário')).toBeVisible();
    expect(h.screen.queryByText('Moradia')).not.toBeInTheDocument();
  });
});
