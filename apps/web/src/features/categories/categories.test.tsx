import { fireEvent, waitFor, within } from '@testing-library/react';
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
    await h.user.type(within(dialog).getByRole('textbox', { name: 'Nome' }), 'Cursos');
    await h.user.click(within(dialog).getByRole('radio', { name: 'Roxo' }));
    await h.user.type(
      within(dialog).getByRole('textbox', { name: /Apelidos/ }),
      'escola, curso, escola',
    );
    await h.user.click(within(dialog).getByRole('button', { name: 'Criar categoria' }));
    await waitFor(() => {
      expect(fake.categories.find((c) => c.name === 'Cursos')).toMatchObject({
        colorIndex: 6,
        customColor: null,
        aliases: ['escola', 'curso'],
        kind: 'expense',
        context: 'personal',
      });
    });
    expect(await h.screen.findByText('Cursos')).toBeVisible();
  });

  it('"Sem cor": nova categoria nasce neutra; dá para tirar a cor de uma existente', async () => {
    session.user = meSolo;
    const h = renderApp('/categorias');
    // Na lista, categoria sem cor (null) tem a bolinha neutra; com cor, a da paleta.
    const outros = await h.screen.findByText('Outros');
    expect(outros.closest('li')?.querySelector('[data-mark]')).toHaveAttribute(
      'data-mark',
      'other',
    );
    const pets = h.screen.getByText('Pets');
    expect(pets.closest('li')?.querySelector('[data-mark]')).toHaveAttribute(
      'data-mark',
      'chart-10',
    );
    const contas = h.screen.getByText('Contas da casa');
    expect(contas.closest('li')?.querySelector('[data-mark]')).toHaveAttribute(
      'data-mark',
      'chart-8',
    );

    await h.user.click(h.screen.getByRole('button', { name: 'Nova categoria' }));
    const dialog = await h.screen.findByRole('dialog', { name: 'Nova categoria' });
    const group = within(dialog).getByRole('group', { name: 'Cor nos gráficos' });
    expect(within(group).getByRole('radio', { name: 'Sem cor' })).toBeChecked();
    expect(within(group).getByText('Cor: Sem cor')).toBeVisible();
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
  it('"Cor nos gráficos": 16 cores com nome (agrupadas por matiz), depois "Sem cor" e "Personalizada"', async () => {
    session.user = meSolo;
    const h = renderApp('/categorias');
    await h.screen.findByText('Moradia');
    await h.user.click(h.screen.getByRole('button', { name: 'Nova categoria' }));
    const dialog = await h.screen.findByRole('dialog', { name: 'Nova categoria' });
    const group = within(dialog).getByRole('group', { name: 'Cor nos gráficos' });
    const names = within(group)
      .getAllByRole('radio')
      .map((r) => r.getAttribute('aria-label') ?? r.closest('label')?.textContent);
    expect(names).toHaveLength(18);
    // Exibição por matiz (o índice salvo não muda); "Cinza" fecha as cores prontas.
    expect(names.slice(0, 16)).toEqual([
      'Vinho',
      'Marrom',
      'Ocre',
      'Bronze',
      'Mostarda',
      'Oliva',
      'Esmeralda',
      'Verde',
      'Turquesa',
      'Azul',
      'Anil',
      'Lavanda',
      'Roxo',
      'Amora',
      'Framboesa',
      'Cinza',
    ]);
    expect(names.slice(16)).toEqual(['Sem cor', 'Personalizada']);
    await h.user.type(within(dialog).getByRole('textbox', { name: 'Nome' }), 'Jardim');
    await h.user.click(within(group).getByRole('radio', { name: 'Anil' }));
    expect(within(group).getByText('Cor: Anil')).toBeVisible();
    await h.user.click(within(dialog).getByRole('button', { name: 'Criar categoria' }));
    await waitFor(() => {
      expect(fake.categories.find((c) => c.name === 'Jardim')).toMatchObject({
        colorIndex: 14,
        customColor: null,
      });
    });
    const jardim = await h.screen.findByText('Jardim');
    expect(jardim.closest('li')?.querySelector('[data-mark]')).toHaveAttribute(
      'data-mark',
      'chart-14',
    );
  });

  it('"Personalizada": seletor nativo, salva customColor e mostra a cor livre na lista', async () => {
    session.user = meSolo;
    const h = renderApp('/categorias');
    await h.user.click(await h.screen.findByRole('button', { name: 'Editar Moradia' }));
    const dialog = await h.screen.findByRole('dialog', { name: 'Editar categoria' });
    const group = within(dialog).getByRole('group', { name: 'Cor nos gráficos' });
    expect(within(group).getByText('Cor: Azul')).toBeVisible();
    // Teclado: "Personalizada" é um radio comum do grupo.
    within(group).getByRole('radio', { name: 'Personalizada' }).focus();
    await h.user.keyboard(' ');
    expect(within(group).getByRole('radio', { name: 'Personalizada' })).toBeChecked();
    const picker = within(group).getByLabelText('Escolher a cor personalizada');
    expect(picker).toHaveAttribute('type', 'color');
    fireEvent.change(picker, { target: { value: '#1d8a4e' } });
    expect(within(group).getByText('Cor: Personalizada (#1d8a4e)')).toBeVisible();
    await h.user.click(within(dialog).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => {
      expect(fake.categories.find((c) => c.id === CAT.housing)).toMatchObject({
        colorIndex: null,
        customColor: '#1d8a4e',
      });
    });
    const moradia = await h.screen.findByText('Moradia');
    const mark = moradia.closest('li')?.querySelector<HTMLElement>('[data-mark]');
    expect(mark).toHaveAttribute('data-mark', 'custom');
    expect(mark?.style.getPropertyValue('--category-color')).toContain('light-dark(');

    // Voltar para uma cor pronta zera a livre.
    await h.user.click(h.screen.getByRole('button', { name: 'Editar Moradia' }));
    const again = await h.screen.findByRole('dialog', { name: 'Editar categoria' });
    expect(within(again).getByRole('radio', { name: 'Personalizada' })).toBeChecked();
    await h.user.click(within(again).getByRole('radio', { name: 'Framboesa' }));
    await h.user.click(within(again).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => {
      expect(fake.categories.find((c) => c.id === CAT.housing)).toMatchObject({
        colorIndex: 9,
        customColor: null,
      });
    });
  });

  it('cor livre parecida com a de outra categoria: avisa (aria-live) e não impede salvar', async () => {
    session.user = meSolo;
    const h = renderApp('/categorias');
    await h.screen.findByText('Moradia');
    await h.user.click(h.screen.getByRole('button', { name: 'Nova categoria' }));
    const dialog = await h.screen.findByRole('dialog', { name: 'Nova categoria' });
    const group = within(dialog).getByRole('group', { name: 'Cor nos gráficos' });
    await h.user.type(within(dialog).getByRole('textbox', { name: 'Nome' }), 'Streaming');
    await h.user.click(within(group).getByRole('radio', { name: 'Personalizada' }));
    // Quase igual ao Anil de "Educação" (cor 14).
    fireEvent.change(within(group).getByLabelText('Escolher a cor personalizada'), {
      target: { value: '#3a86ff' },
    });
    const warning = await within(group).findByText(/parecida com Educação/);
    expect(warning.closest('[aria-live]')).toHaveAttribute('aria-live', 'polite');
    await h.user.click(within(dialog).getByRole('button', { name: 'Criar categoria' }));
    await waitFor(() => {
      expect(fake.categories.find((c) => c.name === 'Streaming')).toMatchObject({
        colorIndex: null,
        customColor: '#3a86ff',
      });
    });
  });

  it('cor pronta já usada: amostra marcada com quem usa e aviso de que uma fica vazada', async () => {
    session.user = meSolo;
    const h = renderApp('/categorias');
    await h.screen.findByText('Moradia');
    await h.user.click(h.screen.getByRole('button', { name: 'Nova categoria' }));
    const dialog = await h.screen.findByRole('dialog', { name: 'Nova categoria' });
    const group = within(dialog).getByRole('group', { name: 'Cor nos gráficos' });
    const ocre = within(group).getByRole('radio', { name: 'Ocre' });
    expect(ocre).toHaveAccessibleDescription('Já usada por Mercado');
    expect(
      within(group).getByRole('radio', { name: 'Framboesa' }),
    ).not.toHaveAccessibleDescription();
    await h.user.click(ocre);
    const warning = await within(group).findByText(/^Mercado já usa Ocre\./);
    expect(warning).toHaveTextContent('fica vazada');
    expect(warning).toHaveTextContent('Ainda livres: Turquesa, Lavanda e Framboesa.');
    expect(warning.closest('[aria-live]')).toHaveAttribute('aria-live', 'polite');
    // Cor livre: nenhum aviso de repetida.
    await h.user.click(within(group).getByRole('radio', { name: 'Framboesa' }));
    expect(within(group).queryByText(/já usa/)).not.toBeInTheDocument();
  });
});
