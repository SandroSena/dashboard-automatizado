import type { RecurringDto } from '@repo/shared';
import { waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { formatDateNumeric } from '@/lib/format';
import { HOUSEHOLD_ID, meCouple, meSolo, server, session } from '@/test/api-mocks';
import { addRecurring, CAT, fake, recurringView, today } from '@/test/fake-api';
import { setMedia } from '@/test/match-media';
import { currentHref, renderApp, type AppHarness } from '@/test/render-app';
import { plain } from '@/test/text';

const DESKTOP = '(min-width: 64rem)';
const WIDE_HEADER = '(min-width: 80rem)';

function desktop() {
  setMedia(DESKTOP, true);
  setMedia(WIDE_HEADER, true);
}

async function pickOption(h: AppHarness, label: string, option: string | RegExp) {
  await h.user.click(h.screen.getByRole('combobox', { name: label }));
  await h.user.click(await h.screen.findByRole('option', { name: option }));
}

function rec(description: string): RecurringDto {
  const r = fake.recurring.find((x) => x.description === description);
  if (!r) throw new Error(description);
  return recurringView(r);
}

const nextOf = (description: string) => {
  const next = rec(description).nextOccurrenceOn;
  if (!next) throw new Error('sem próximo');
  return formatDateNumeric(next, true);
};

async function openPage(path = '/lancamentos/recorrentes') {
  const h = renderApp(path);
  await h.screen.findByRole('heading', { level: 1, name: 'Recorrentes' });
  return h;
}

const activeList = (h: AppHarness) => h.screen.findByRole('list', { name: 'Recorrentes ativos' });

async function openRow(h: AppHarness, name: RegExp) {
  await h.user.click(within(await activeList(h)).getByRole('button', { name }));
  return h.screen.findByRole('dialog', { name: 'Editar recorrente' });
}

describe('Recorrentes — lista', () => {
  it('aba de Lançamentos: ordem pelo próximo, "Começa em", total por mês e cancelados recolhidos', async () => {
    desktop();
    session.user = meSolo;
    const h = await openPage();

    // Abas como links (rota própria), "Recorrentes" marcada; o menu continua em "Lançamentos".
    const tabs = h.screen.getByRole('navigation', { name: 'Lançamentos e recorrentes' });
    expect(within(tabs).getByRole('link', { name: 'Recorrentes' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(tabs).getByRole('link', { name: 'Lançamentos' })).not.toHaveAttribute(
      'aria-current',
    );
    const nav = h.screen.getByRole('navigation', { name: 'Principal' });
    expect(within(nav).getByRole('link', { name: 'Lançamentos' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    const list = await activeList(h);
    const rows = within(list).getAllByRole('button');
    const names = rows.map((b) => b.getAttribute('aria-label')?.split(',')[0]);
    // Ordem: próxima cobrança (o que começa depois fica por último).
    const expected = ['Netflix', 'Academia', 'Curso de inglês']
      .map((d) => rec(d))
      .sort((a, b) => (a.nextOccurrenceOn ?? '').localeCompare(b.nextOccurrenceOn ?? ''))
      .map((r) => r.description);
    expect(names).toEqual([...expected, 'Aulas de violão']);

    const curso = within(list).getByRole('button', { name: /^Curso de inglês/ });
    expect(curso).toHaveTextContent('Todo dia 31 (ou o último)');
    expect(curso).toHaveTextContent('Itaú');
    expect(curso).toHaveTextContent('Pix');
    expect(plain(curso.textContent)).toContain('R$ 389,00por mês');
    const violao = within(list).getByRole('button', { name: /^Aulas de violão/ });
    expect(violao).toHaveTextContent(`Começa em ${nextOf('Aulas de violão')}`);
    const netflix = within(list).getByRole('button', { name: /^Netflix/ });
    expect(netflix).toHaveTextContent('Todo dia 12');
    expect(netflix.getAttribute('aria-label')).toMatch(/^Netflix, R\$\s55,90 por mês, todo dia 12/);

    // Total: só os ativos que já começaram (Netflix + Academia + Curso).
    const summary = h.screen.getByLabelText('Resumo dos recorrentes');
    expect(plain(summary.textContent)).toContain('Por mês');
    expect(plain(summary.textContent)).toContain('R$ 574,80');
    expect(plain(summary.textContent)).toContain('3 recorrentes ativos · 1 começa depois');
    expect(plain(summary.textContent)).toContain('Próximo lançamento');

    // Cancelados: recolhidos no fim.
    const canceled = h.screen.getByText('Cancelados (1)').closest('details');
    expect(canceled).not.toHaveAttribute('open');
    expect(within(canceled as HTMLElement).getByText('não geram mais lançamentos')).toBeVisible();
  });

  it('cancelado abre só leitura, com "Ver lançamentos"', async () => {
    desktop();
    session.user = meSolo;
    const h = await openPage();
    await h.user.click(await h.screen.findByText('Cancelados (1)'));
    const list = h.screen.getByRole('list', { name: 'Recorrentes cancelados' });
    const row = within(list).getByRole('button', { name: /^Revista digital/ });
    expect(row).toHaveTextContent('Cancelado');
    expect(row).toHaveTextContent('4 lançamentos feitos');
    await h.user.click(row);
    const dialog = await h.screen.findByRole('dialog', { name: 'Recorrente cancelado' });
    expect(within(dialog).getByText('Este recorrente foi cancelado')).toBeVisible();
    expect(within(dialog).queryByRole('button', { name: 'Salvar' })).not.toBeInTheDocument();
    const link = within(dialog).getByRole('link', { name: 'Ver lançamentos' });
    expect(link.getAttribute('href')).toContain(`recorrente=${rec('Revista digital').id}`);
  });

  it('casal: só os do casal, "Você paga"/"Laura paga", total e "Sua metade" da API', async () => {
    desktop();
    session.user = meCouple;
    // Valor ímpar criado por quem vê: o centavo fica com ele (a API decide; 8975 → 4488).
    addRecurring({
      description: 'Streaming',
      amountCents: 8_975,
      categoryId: CAT.hhLeisure,
      dayOfMonth: 20,
      createdByUserId: meCouple.id,
      paidByUserId: meCouple.id,
    });
    const h = await openPage('/lancamentos/recorrentes?escopo=casal');
    const list = await activeList(h);
    expect(within(list).getAllByRole('button')).toHaveLength(3);
    expect(within(list).getByRole('button', { name: /^Aluguel/ })).toHaveTextContent('Você paga');
    expect(within(list).getByRole('button', { name: /^Internet/ })).toHaveTextContent('Laura paga');
    expect(within(list).queryByRole('button', { name: /^Netflix/ })).not.toBeInTheDocument();
    const summary = h.screen.getByLabelText('Resumo dos recorrentes');
    expect(plain(summary.textContent)).toContain('Por mês, no casal');
    // Total 285.000 + 11.990 + 8.975; metade 142.500 + 5.995 + 4.488 (vindas do summary).
    expect(plain(summary.textContent)).toContain('R$ 3.059,65');
    expect(plain(summary.textContent)).toContain('Sua metade: R$ 1.529,83 · 3 ativos');
    expect(plain(summary.textContent)).not.toContain('divididos meio a meio');
  });

  it('vazio ensina (botão + frase do Claude); erro com "Tentar de novo"', async () => {
    desktop();
    session.user = meSolo;
    fake.recurring = [];
    const h = await openPage();
    expect(await h.screen.findByText('Nenhum recorrente ainda')).toBeVisible();
    expect(h.screen.getByText('“Netflix 55,90 todo dia 12 no Nubank”')).toBeVisible();
    expect(h.screen.getByRole('button', { name: 'Novo recorrente' })).toBeVisible();
  });

  it('erro ao carregar: mensagem e "Tentar de novo" busca de novo', async () => {
    desktop();
    session.user = meSolo;
    fake.failures.set('/api/recurring', 500);
    const h = await openPage();
    expect(await h.screen.findByText('Não foi possível carregar os recorrentes.')).toBeVisible();
    fake.failures.clear();
    await h.user.click(h.screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await activeList(h)).toBeVisible();
  });
});

describe('Recorrentes — criar', () => {
  it('pessoal exige banco; Tipo Despesa por padrão, sem Parcelas; cria e mostra na lista', async () => {
    desktop();
    session.user = meSolo;
    const h = await openPage();
    await h.user.click(await h.screen.findByRole('button', { name: 'Novo recorrente' }));
    const dialog = await h.screen.findByRole('dialog', { name: 'Novo recorrente' });
    expect(within(dialog).getByText('Só o que tem o mesmo valor todo mês')).toBeVisible();
    // Sem casal, o aviso não fala do casal.
    expect(within(dialog).queryByText(/Receita recorrente só no pessoal/)).not.toBeInTheDocument();
    const type = within(dialog).getByRole('group', { name: 'Tipo' });
    expect(within(type).getByRole('radio', { name: 'Despesa' })).toBeChecked();
    expect(within(dialog).queryByLabelText('Parcelas')).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText('Começa em')).toHaveValue(today());

    await h.user.type(within(dialog).getByRole('textbox', { name: 'Descrição' }), 'Spotify');
    await h.user.type(within(dialog).getByLabelText('Valor por mês'), '21,90');
    await pickOption(h, 'Categoria', 'Assinaturas');
    await h.user.type(within(dialog).getByLabelText('Dia da cobrança'), '32');
    await h.user.click(within(dialog).getByRole('button', { name: 'Criar recorrente' }));
    expect(await within(dialog).findByText('Escolha o banco.')).toBeVisible();
    expect(within(dialog).getByText('Escolha um dia de 1 a 31.')).toBeVisible();

    await h.user.clear(within(dialog).getByLabelText('Dia da cobrança'));
    await h.user.type(within(dialog).getByLabelText('Dia da cobrança'), '30');
    expect(within(dialog).getByText('Em meses mais curtos, no último dia.')).toBeVisible();
    const bank = within(dialog).getByRole('group', { name: 'Banco' });
    await h.user.click(within(bank).getByRole('radio', { name: 'Nubank' }));
    await h.user.click(within(dialog).getByRole('button', { name: 'Criar recorrente' }));

    await waitFor(() => {
      expect(h.screen.queryByRole('dialog', { name: 'Novo recorrente' })).not.toBeInTheDocument();
    });
    const created = fake.recurring.find((r) => r.description === 'Spotify');
    expect(created).toMatchObject({
      context: 'personal',
      type: 'expense',
      amountCents: 2190,
      bank: 'nubank',
      dayOfMonth: 30,
      startsOn: today(),
    });
    expect(await h.screen.findByText('Spotify criado')).toBeVisible();
    expect(
      await within(await activeList(h)).findByRole('button', { name: /^Spotify/ }),
    ).toBeVisible();
  });

  it('casal: sem Banco e "Quem paga: Você" só leitura; envia sem banco', async () => {
    desktop();
    session.user = meCouple;
    const h = await openPage('/lancamentos/recorrentes?escopo=casal');
    await h.user.click(await h.screen.findByRole('button', { name: 'Novo recorrente' }));
    const dialog = await h.screen.findByRole('dialog', { name: 'Novo recorrente' });
    expect(within(dialog).getByRole('radio', { name: 'Casal' })).toBeChecked();
    // Casal só tem despesa: sem o seletor de Tipo; o aviso diz onde fica a receita.
    expect(within(dialog).queryByRole('group', { name: 'Tipo' })).not.toBeInTheDocument();
    expect(within(dialog).getByText(/Receita recorrente só no pessoal\./)).toBeVisible();
    expect(within(dialog).queryByRole('group', { name: 'Banco' })).not.toBeInTheDocument();
    expect(within(dialog).getByText('Quem paga')).toBeVisible();
    expect(within(dialog).getByText('Você')).toBeVisible();
    expect(
      within(dialog).getByText(/No casal, quem paga é sempre quem criou o recorrente/),
    ).toBeVisible();

    await h.user.type(within(dialog).getByRole('textbox', { name: 'Descrição' }), 'Condomínio');
    await h.user.type(within(dialog).getByLabelText('Valor por mês'), '680');
    await pickOption(h, 'Categoria', 'Moradia');
    await h.user.type(within(dialog).getByLabelText('Dia da cobrança'), '10');
    await h.user.click(within(dialog).getByRole('button', { name: 'Criar recorrente' }));
    await waitFor(() => {
      expect(fake.recurring.some((r) => r.description === 'Condomínio')).toBe(true);
    });
    const created = fake.recurring.find((r) => r.description === 'Condomínio');
    expect(created).toMatchObject({
      context: 'household',
      type: 'expense',
      householdId: HOUSEHOLD_ID,
      bank: null,
      amountCents: 68000,
    });
  });

  it('erro 422 do servidor vai para o campo (categoria arquivada)', async () => {
    desktop();
    session.user = meSolo;
    server.use(
      http.post('*/api/recurring', () =>
        HttpResponse.json(
          {
            type: 'urn:financas:problem:validation_failed',
            title: 'Dados inválidos',
            status: 422,
            code: 'validation_failed',
            detail: 'Dados inválidos',
            errors: [{ path: 'categoryId', message: 'Categoria arquivada' }],
          },
          { status: 422, headers: { 'content-type': 'application/problem+json' } },
        ),
      ),
    );
    const h = await openPage();
    await h.user.click(await h.screen.findByRole('button', { name: 'Novo recorrente' }));
    const dialog = await h.screen.findByRole('dialog', { name: 'Novo recorrente' });
    await h.user.type(within(dialog).getByRole('textbox', { name: 'Descrição' }), 'Jornal');
    await h.user.type(within(dialog).getByLabelText('Valor por mês'), '30');
    await pickOption(h, 'Categoria', 'Assinaturas');
    await h.user.type(within(dialog).getByLabelText('Dia da cobrança'), '3');
    await h.user.click(within(dialog).getByRole('radio', { name: 'Itaú' }));
    await h.user.click(within(dialog).getByRole('button', { name: 'Criar recorrente' }));
    expect(await within(dialog).findByText('Categoria arquivada')).toBeVisible();
  });

  it('atalho do Lançar leva o que já foi preenchido para o "Novo recorrente"', async () => {
    desktop();
    session.user = meSolo;
    const h = renderApp('/lancamentos');
    await h.screen.findByRole('heading', { level: 1, name: 'Lançamentos' });
    await h.user.click(await h.screen.findByRole('button', { name: 'Lançar' }));
    const launch = await h.screen.findByRole('dialog', { name: 'Lançar' });
    await h.user.type(within(launch).getByLabelText('Valor'), '55,90');
    await h.user.type(within(launch).getByRole('textbox', { name: 'Descrição' }), 'Disney+');
    await h.user.click(within(launch).getByRole('radio', { name: 'Nubank' }));
    // Despesa parcelada não tem o atalho.
    const installments = within(launch).getByLabelText('Parcelas');
    await h.user.clear(installments);
    await h.user.type(installments, '3');
    expect(
      within(launch).queryByRole('button', { name: 'Criar como recorrente' }),
    ).not.toBeInTheDocument();
    await h.user.clear(installments);
    await h.user.type(installments, '1');
    expect(within(launch).getByText(/Repete todo mês com o mesmo valor\?/)).toBeVisible();
    await h.user.click(within(launch).getByRole('button', { name: 'Criar como recorrente' }));

    const dialog = await h.screen.findByRole('dialog', { name: 'Novo recorrente' });
    expect(currentHref(h.history)).toContain('/lancamentos/recorrentes');
    expect(within(dialog).getByRole('textbox', { name: 'Descrição' })).toHaveValue('Disney+');
    expect(within(dialog).getByLabelText('Valor por mês')).toHaveValue('55,90');
    expect(within(dialog).getByRole('radio', { name: 'Nubank' })).toBeChecked();
    expect(within(dialog).getByLabelText('Dia da cobrança')).toHaveValue(
      String(Number(today().slice(8))),
    );
    expect(within(dialog).getByRole('radio', { name: 'Despesa' })).toBeChecked();
  });

  it('atalho do Lançar com Receita pessoal leva o tipo junto', async () => {
    desktop();
    session.user = meSolo;
    const h = renderApp('/lancamentos');
    await h.screen.findByRole('heading', { level: 1, name: 'Lançamentos' });
    await h.user.click(await h.screen.findByRole('button', { name: 'Lançar' }));
    const launch = await h.screen.findByRole('dialog', { name: 'Lançar' });
    await h.user.click(within(launch).getByRole('radio', { name: 'Receita' }));
    await h.user.type(within(launch).getByLabelText('Valor'), '5.000');
    await h.user.type(within(launch).getByRole('textbox', { name: 'Descrição' }), 'Salário');
    await h.user.click(within(launch).getByRole('button', { name: 'Criar como recorrente' }));
    const dialog = await h.screen.findByRole('dialog', { name: 'Novo recorrente' });
    expect(within(dialog).getByRole('radio', { name: 'Receita' })).toBeChecked();
    expect(within(dialog).getByRole('textbox', { name: 'Descrição' })).toHaveValue('Salário');
    expect(within(dialog).getByLabelText('Dia do recebimento')).toBeInTheDocument();
  });

  it('receita pessoal: troca a lista de categorias, limpa a incompatível e cria com type income', async () => {
    desktop();
    session.user = meSolo;
    const h = await openPage();
    await h.user.click(await h.screen.findByRole('button', { name: 'Novo recorrente' }));
    const dialog = await h.screen.findByRole('dialog', { name: 'Novo recorrente' });
    await pickOption(h, 'Categoria', 'Assinaturas');
    expect(within(dialog).getByRole('combobox', { name: 'Categoria' })).toHaveTextContent(
      'Assinaturas',
    );

    await h.user.click(within(dialog).getByRole('radio', { name: 'Receita' }));
    // A categoria de despesa não vale para receita: volta a vazia.
    await waitFor(() => {
      expect(within(dialog).getByRole('combobox', { name: 'Categoria' })).toHaveTextContent(
        'Escolha uma categoria',
      );
    });
    await h.user.click(within(dialog).getByRole('combobox', { name: 'Categoria' }));
    expect(await h.screen.findByRole('option', { name: 'Salário' })).toBeInTheDocument();
    expect(h.screen.queryByRole('option', { name: 'Assinaturas' })).not.toBeInTheDocument();
    await h.user.click(h.screen.getByRole('option', { name: 'Salário' }));

    await h.user.type(within(dialog).getByRole('textbox', { name: 'Descrição' }), 'Salário fixo');
    await h.user.type(within(dialog).getByLabelText('Valor por mês'), '5.000,00');
    await h.user.type(within(dialog).getByLabelText('Dia do recebimento'), '5');
    expect(within(dialog).getByText('Banco da conta onde o dinheiro entra.')).toBeVisible();
    await h.user.click(within(dialog).getByRole('radio', { name: 'Itaú' }));
    await h.user.click(within(dialog).getByRole('button', { name: 'Criar recorrente' }));

    await waitFor(() => {
      expect(fake.recurring.some((r) => r.description === 'Salário fixo')).toBe(true);
    });
    expect(fake.recurring.find((r) => r.description === 'Salário fixo')).toMatchObject({
      context: 'personal',
      type: 'income',
      amountCents: 500_000,
      bank: 'itau',
      category: { id: CAT.salary },
    });
  });

  it('casal: escolher Casal some com o Tipo e volta a Despesa', async () => {
    desktop();
    session.user = meCouple;
    const h = await openPage();
    await h.user.click(await h.screen.findByRole('button', { name: 'Novo recorrente' }));
    const dialog = await h.screen.findByRole('dialog', { name: 'Novo recorrente' });
    await h.user.click(within(dialog).getByRole('radio', { name: 'Receita' }));
    await h.user.click(within(dialog).getByRole('radio', { name: 'Casal' }));
    expect(within(dialog).queryByRole('group', { name: 'Tipo' })).not.toBeInTheDocument();
    await h.user.click(within(dialog).getByRole('radio', { name: 'Pessoal' }));
    expect(within(dialog).getByRole('radio', { name: 'Despesa' })).toBeChecked();
  });
});

describe('Recorrentes — prévia das datas (API)', () => {
  const DATES =
    /Próximos lançamentos: \d{2}\/\d{2}\/\d{4}, \d{2}\/\d{2}\/\d{4} e \d{2}\/\d{2}\/\d{4}\./;

  async function openCreate() {
    const h = await openPage();
    await h.user.click(await h.screen.findByRole('button', { name: 'Novo recorrente' }));
    const dialog = await h.screen.findByRole('dialog', { name: 'Novo recorrente' });
    return { h, dialog };
  }

  it('criar: pede o dia; com o dia, mostra as 3 próximas datas', async () => {
    desktop();
    session.user = meSolo;
    const { h, dialog } = await openCreate();
    expect(
      within(dialog).getByText('Escolha o dia da cobrança para ver as próximas datas.'),
    ).toBeVisible();
    await h.user.type(within(dialog).getByLabelText('Dia da cobrança'), '5');
    const text = await within(dialog).findByText(DATES);
    expect(text.textContent).toMatch(/Próximos lançamentos: 05\//);
    expect(text.textContent).not.toMatch(/sai hoje/);
  });

  it('criar com o dia de hoje: "O primeiro sai hoje, assim que criar."', async () => {
    desktop();
    session.user = meSolo;
    const { h, dialog } = await openCreate();
    await h.user.type(
      within(dialog).getByLabelText('Dia da cobrança'),
      String(Number(today().slice(8))),
    );
    expect(
      await within(dialog).findByText(/^O primeiro sai hoje, assim que criar\./),
    ).toBeVisible();
  });

  it('erro na prévia some em silêncio e não impede criar', async () => {
    desktop();
    session.user = meSolo;
    server.use(http.post('*/api/recurring/preview', () => HttpResponse.json({}, { status: 500 })));
    const { h, dialog } = await openCreate();
    await h.user.type(within(dialog).getByRole('textbox', { name: 'Descrição' }), 'Jornal');
    await h.user.type(within(dialog).getByLabelText('Valor por mês'), '30');
    await pickOption(h, 'Categoria', 'Assinaturas');
    await h.user.click(within(dialog).getByRole('radio', { name: 'Itaú' }));
    await h.user.type(within(dialog).getByLabelText('Dia da cobrança'), '3');
    await new Promise((r) => setTimeout(r, 500));
    expect(within(dialog).queryByText(/Próximos lançamentos/)).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();
    await h.user.click(within(dialog).getByRole('button', { name: 'Criar recorrente' }));
    await waitFor(() => {
      expect(fake.recurring.some((r) => r.description === 'Jornal')).toBe(true);
    });
  });

  it('editar: mudar o dia troca a prévia pelas novas datas da API', async () => {
    desktop();
    session.user = meSolo;
    const h = await openPage();
    const dialog = await openRow(h, /^Netflix/);
    const day = within(dialog).getByLabelText('Dia da cobrança');
    await h.user.clear(day);
    await h.user.type(day, '20');
    expect(
      within(dialog).getByText(/O novo dia vale a partir do próximo lançamento ainda não feito\./),
    ).toBeVisible();
    const text = await within(dialog).findByText(/Próximos lançamentos: 20\//);
    expect(text.textContent).toMatch(DATES);
  });
});

describe('Recorrentes — receita (só pessoal)', () => {
  function addSalary(o: { startsOn?: string; canceledAt?: string } = {}) {
    return addRecurring({
      description: 'Salário fixo',
      amountCents: 500_000,
      categoryId: CAT.salary,
      dayOfMonth: 5,
      bank: 'itau',
      paymentMethod: null,
      createdByUserId: meSolo.id,
      type: 'income',
      ...o,
    });
  }

  it('lista: receita com "+" e a cor de receita; resumo separa gastos e receitas', async () => {
    desktop();
    session.user = meSolo;
    addSalary();
    const h = await openPage();
    const list = await activeList(h);
    const row = within(list).getByRole('button', { name: /^Salário fixo/ });
    expect(row.getAttribute('aria-label')).toMatch(
      /^Salário fixo, receita de R\$\s5\.000,00 por mês/,
    );
    const value = within(row).getByText(/R\$\s5\.000,00/);
    expect(plain(value.textContent)).toBe('+R$ 5.000,00');
    expect(value).toHaveClass('text-positive');
    // Despesa continua sem sinal e neutra.
    const netflix = within(within(list).getByRole('button', { name: /^Netflix/ })).getByText(
      /R\$\s55,90/,
    );
    expect(plain(netflix.textContent)).toBe('R$ 55,90');
    expect(netflix).not.toHaveClass('text-positive');

    const summary = h.screen.getByLabelText('Resumo dos recorrentes');
    expect(plain(summary.textContent)).toContain('Gastos por mês');
    expect(plain(summary.textContent)).toContain('R$ 574,80');
    expect(plain(summary.textContent)).toContain('3 gastos ativos · 1 começa depois');
    expect(plain(summary.textContent)).toContain('Receitas por mês');
    expect(plain(summary.textContent)).toContain('R$ 5.000,00');
    expect(plain(summary.textContent)).toContain('1 receita ativa');
  });

  it('receita que ainda não começou: resumo continua só "Por mês"', async () => {
    desktop();
    session.user = meSolo;
    addSalary({ startsOn: '2099-01-01' });
    const h = await openPage();
    await activeList(h);
    const summary = h.screen.getByLabelText('Resumo dos recorrentes');
    expect(plain(summary.textContent)).not.toContain('Receitas por mês');
    expect(plain(summary.textContent)).toContain('Por mês');
  });

  it('editar: Tipo só leitura (Despesa desabilitada) e não é enviado', async () => {
    desktop();
    session.user = meSolo;
    const salary = addSalary();
    const h = await openPage();
    const dialog = await openRow(h, /^Salário fixo/);
    const type = within(dialog).getByRole('group', { name: 'Tipo' });
    expect(within(type).getByRole('radio', { name: 'Receita' })).toBeChecked();
    expect(within(type).getByRole('radio', { name: 'Despesa' })).toBeDisabled();
    expect(within(dialog).getByText('Para mudar o tipo, cancele este e crie outro.')).toBeVisible();
    expect(within(dialog).getByLabelText('Dia do recebimento')).toHaveValue('5');

    const value = within(dialog).getByLabelText('Valor por mês');
    await h.user.clear(value);
    await h.user.type(value, '5.200,00');
    await h.user.click(within(dialog).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => {
      expect(rec('Salário fixo').amountCents).toBe(520_000);
    });
    expect(rec('Salário fixo')).toMatchObject({ id: salary.id, type: 'income' });
  });

  it('editar despesa do pessoal: Receita desabilitada', async () => {
    desktop();
    session.user = meSolo;
    const h = await openPage();
    const dialog = await openRow(h, /^Netflix/);
    const type = within(dialog).getByRole('group', { name: 'Tipo' });
    expect(within(type).getByRole('radio', { name: 'Despesa' })).toBeChecked();
    expect(within(type).getByRole('radio', { name: 'Receita' })).toBeDisabled();
  });

  it('editar do casal: sem o Tipo', async () => {
    desktop();
    session.user = meCouple;
    const h = await openPage('/lancamentos/recorrentes?escopo=casal');
    const dialog = await openRow(h, /^Aluguel/);
    expect(within(dialog).queryByRole('group', { name: 'Tipo' })).not.toBeInTheDocument();
  });

  it('cancelada abre só leitura com "Tipo: Receita"', async () => {
    desktop();
    session.user = meSolo;
    addSalary({ canceledAt: `${today()}T12:00:00.000Z` });
    const h = await openPage();
    await h.user.click(await h.screen.findByText('Cancelados (2)'));
    const list = h.screen.getByRole('list', { name: 'Recorrentes cancelados' });
    await h.user.click(within(list).getByRole('button', { name: /^Salário fixo/ }));
    const dialog = await h.screen.findByRole('dialog', { name: 'Recorrente cancelado' });
    expect(plain(dialog.textContent)).toContain('TipoReceita');
    expect(plain(dialog.textContent)).toContain('Dia do recebimento');
  });

  it('servidor recusa receita no casal: a mensagem vai para o formulário', async () => {
    desktop();
    session.user = meCouple;
    server.use(
      http.post('*/api/recurring', () =>
        HttpResponse.json(
          {
            type: 'urn:financas:problem:validation_failed',
            title: 'Dados inválidos',
            status: 400,
            code: 'validation_failed',
            detail: 'Dados inválidos',
            errors: [
              {
                path: 'type',
                message: 'No casal, recorrente é só despesa: receita recorrente só no pessoal',
              },
            ],
          },
          { status: 400, headers: { 'content-type': 'application/problem+json' } },
        ),
      ),
    );
    const h = await openPage();
    await h.user.click(await h.screen.findByRole('button', { name: 'Novo recorrente' }));
    const dialog = await h.screen.findByRole('dialog', { name: 'Novo recorrente' });
    await h.user.click(within(dialog).getByRole('radio', { name: 'Receita' }));
    await pickOption(h, 'Categoria', 'Salário');
    await h.user.type(within(dialog).getByRole('textbox', { name: 'Descrição' }), 'Salário');
    await h.user.type(within(dialog).getByLabelText('Valor por mês'), '5.000');
    await h.user.type(within(dialog).getByLabelText('Dia do recebimento'), '5');
    await h.user.click(within(dialog).getByRole('radio', { name: 'Itaú' }));
    await h.user.click(within(dialog).getByRole('button', { name: 'Criar recorrente' }));
    expect(
      await within(dialog).findByText(
        'No casal, recorrente é só despesa: receita recorrente só no pessoal',
      ),
    ).toBeVisible();
  });
});

describe('Recorrentes — editar e cancelar', () => {
  it('mudar o valor diz a partir de quando vale; salva só o que mudou', async () => {
    desktop();
    session.user = meSolo;
    const h = await openPage();
    const dialog = await openRow(h, /^Netflix/);
    expect(plain(dialog.textContent)).toMatch(/Desde \d{2}\/\d{2}\/\d{4} · 9 lançamentos feitos/);
    expect(within(dialog).getByRole('link', { name: 'Ver lançamentos' })).toBeVisible();
    // Prévia das próximas 3 datas (vinda da API).
    const dates = rec('Netflix').nextOccurrences.map((d) => formatDateNumeric(d, true));
    expect(plain(dialog.textContent)).toContain(
      `Próximos lançamentos: ${dates[0] ?? ''}, ${dates[1] ?? ''} e ${dates[2] ?? ''}.`,
    );
    expect(within(dialog).getByText('Começou em')).toBeVisible();
    expect(within(dialog).queryByText(/O novo valor vale/)).not.toBeInTheDocument();

    const value = within(dialog).getByLabelText('Valor por mês');
    await h.user.clear(value);
    await h.user.type(value, '59,90');
    expect(
      within(dialog).getByText(
        `O novo valor vale a partir do próximo lançamento, em ${nextOf('Netflix')}. Os 9 já feitos não mudam.`,
      ),
    ).toBeVisible();
    // Dois "Cancelar" nunca: "Fechar" e "Cancelar recorrente".
    // (o "×" do diálogo também se chama "Fechar")
    expect(within(dialog).getAllByRole('button', { name: 'Fechar' })).toHaveLength(2);
    expect(within(dialog).queryByRole('button', { name: 'Cancelar' })).not.toBeInTheDocument();

    await h.user.click(within(dialog).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => {
      expect(rec('Netflix').amountCents).toBe(5990);
    });
    expect(await h.screen.findByText('Recorrente atualizado')).toBeVisible();
  });

  it('cancelar pede confirmação ("Manter recorrente" volta) e manda para Cancelados', async () => {
    desktop();
    session.user = meSolo;
    const h = await openPage();
    let dialog = await openRow(h, /^Netflix/);
    await h.user.click(within(dialog).getByRole('button', { name: 'Cancelar recorrente' }));
    let confirm = await h.screen.findByRole('alertdialog', {
      name: 'Cancelar o recorrente Netflix?',
    });
    expect(plain(confirm.textContent)).toContain(
      `Nenhum lançamento novo será criado a partir de ${nextOf('Netflix')}.`,
    );
    expect(plain(confirm.textContent)).toContain(
      'Os 9 já feitos continuam na sua lista e podem ser editados um a um.',
    );
    // Foco inicial no seguro.
    expect(within(confirm).getByRole('button', { name: 'Manter recorrente' })).toHaveFocus();
    await h.user.click(within(confirm).getByRole('button', { name: 'Manter recorrente' }));
    dialog = await h.screen.findByRole('dialog', { name: 'Editar recorrente' });
    expect(rec('Netflix').status).toBe('active');

    await h.user.click(within(dialog).getByRole('button', { name: 'Cancelar recorrente' }));
    confirm = await h.screen.findByRole('alertdialog', { name: 'Cancelar o recorrente Netflix?' });
    await h.user.click(within(confirm).getByRole('button', { name: 'Cancelar recorrente' }));
    expect(await h.screen.findByText('Netflix cancelado')).toBeVisible();
    await waitFor(() => {
      expect(rec('Netflix').status).toBe('canceled');
    });
    expect(await h.screen.findByText('Cancelados (2)')).toBeVisible();
    expect(
      within(await activeList(h)).queryByRole('button', { name: /^Netflix/ }),
    ).not.toBeInTheDocument();
  });

  it('409 "recurring_canceled" ao salvar: mostra o motivo no formulário', async () => {
    desktop();
    session.user = meSolo;
    server.use(
      http.patch('*/api/recurring/:id', () =>
        HttpResponse.json(
          {
            type: 'urn:financas:problem:recurring_canceled',
            title: 'Conflito',
            status: 409,
            code: 'recurring_canceled',
            detail: 'Este recorrente foi cancelado e não pode mais ser alterado.',
          },
          { status: 409, headers: { 'content-type': 'application/problem+json' } },
        ),
      ),
    );
    const h = await openPage();
    const dialog = await openRow(h, /^Academia/);
    const value = within(dialog).getByLabelText('Valor por mês');
    await h.user.clear(value);
    await h.user.type(value, '139,90');
    await h.user.click(within(dialog).getByRole('button', { name: 'Salvar' }));
    expect(
      await within(dialog).findByText(
        'Este recorrente foi cancelado e não pode mais ser alterado.',
      ),
    ).toBeVisible();
    // Rollback: o valor otimista volta (a lista aparece de novo ao fechar).
    const closeButtons = within(dialog).getAllByRole('button', { name: 'Fechar' });
    const footerClose = closeButtons[closeButtons.length - 1];
    if (footerClose) await h.user.click(footerClose);
    await waitFor(() => {
      expect(
        within(h.screen.getByRole('list', { name: 'Recorrentes ativos' })).getByRole('button', {
          name: /^Academia, R\$\s129,90/,
        }),
      ).toBeInTheDocument();
    });
  });
});

describe('Recorrentes — na lista de lançamentos (M1)', () => {
  function addGenerated() {
    const r = rec('Netflix');
    const t = {
      id: '0193a000-0000-7000-8000-ab0000009999',
      context: 'personal' as const,
      householdId: null,
      type: 'expense' as const,
      amountCents: r.amountCents,
      occurredOn: today(),
      description: 'Netflix',
      paymentMethod: 'credit' as const,
      bank: 'nubank' as const,
      category: r.category,
      paidByUserId: null,
      createdByUserId: r.createdByUserId,
      installment: null,
      recurringId: r.id,
    };
    fake.transactions.push(t);
    return t;
  }

  it('selo neutro "Recorrente" no lugar do "3/10"', async () => {
    desktop();
    session.user = meSolo;
    addGenerated();
    const h = renderApp('/lancamentos');
    const row = await h.screen.findByRole('button', { name: /^Netflix/ });
    expect(within(row).getByText('Recorrente')).toBeVisible();
    // Os comuns não têm o selo.
    expect(
      within(h.screen.getByRole('button', { name: /^iFood/ })).queryByText('Recorrente'),
    ).not.toBeInTheDocument();
  });

  it('editor do gerado: resumo + "Editar o recorrente" abre o editar do recorrente', async () => {
    desktop();
    session.user = meSolo;
    const t = addGenerated();
    const h = renderApp(`/lancamentos?lancamento=${t.id}`);
    const editor = await h.screen.findByRole('dialog', { name: 'Editar lançamento' });
    expect(
      await within(editor).findByText('Gerado pelo recorrente Netflix (todo dia 12).'),
    ).toBeVisible();
    expect(
      within(editor).getByText(
        'Mudar aqui altera só este mês. Para mudar os próximos, edite o recorrente.',
      ),
    ).toBeVisible();
    await h.user.click(within(editor).getByRole('button', { name: 'Editar o recorrente' }));
    await waitFor(() => {
      expect(currentHref(h.history)).toContain(
        `/lancamentos/recorrentes?recorrente=${rec('Netflix').id}`,
      );
    });
    expect(await h.screen.findByRole('dialog', { name: 'Editar recorrente' })).toBeVisible();
    expect(h.screen.queryByRole('dialog', { name: 'Editar lançamento' })).not.toBeInTheDocument();
  });

  it('excluir um gerado avisa que o recorrente continua', async () => {
    desktop();
    session.user = meSolo;
    const t = addGenerated();
    const h = renderApp(`/lancamentos?lancamento=${t.id}`);
    const editor = await h.screen.findByRole('dialog', { name: 'Editar lançamento' });
    await within(editor).findByText('Gerado pelo recorrente Netflix (todo dia 12).');
    await h.user.click(within(editor).getByRole('button', { name: 'Excluir' }));
    const confirm = await h.screen.findByRole('alertdialog', { name: 'Excluir lançamento?' });
    expect(plain(confirm.textContent)).toContain(
      `Só o Netflix de ${formatDateNumeric(today(), true)} sai da lista. O recorrente continua: o próximo será em ${nextOf('Netflix')}.`,
    );
    expect(within(confirm).getByRole('button', { name: 'Manter' })).toBeVisible();
  });

  it('"Ver lançamentos": lista só dos gerados, com aviso e "Limpar"', async () => {
    desktop();
    session.user = meSolo;
    addGenerated();
    const h = renderApp(`/lancamentos?recorrente=${rec('Netflix').id}`);
    expect(await h.screen.findByText('Netflix', { selector: 'strong' })).toBeVisible();
    expect(h.screen.getByText(/Gerados por/)).toBeVisible();
    expect(await h.screen.findByRole('button', { name: /^Netflix/ })).toBeVisible();
    expect(h.screen.queryByRole('button', { name: /^iFood/ })).not.toBeInTheDocument();
    await h.user.click(h.screen.getByRole('button', { name: 'Limpar' }));
    await waitFor(() => {
      expect(currentHref(h.history)).not.toContain('recorrente=');
    });
    expect(await h.screen.findByRole('button', { name: /^iFood/ })).toBeVisible();
    expect(h.screen.queryByText(/Gerados por/)).not.toBeInTheDocument();
  });

  it('excluir categoria usada por recorrente: 409 com o motivo', async () => {
    desktop();
    session.user = meSolo;
    addRecurring({
      description: 'Ração',
      amountCents: 15_000,
      categoryId: CAT.custom,
      dayOfMonth: 8,
      createdByUserId: meSolo.id,
    });
    const h = renderApp('/categorias');
    await h.user.click(await h.screen.findByRole('button', { name: 'Excluir Pets' }));
    const confirm = await h.screen.findByRole('alertdialog', { name: 'Excluir Pets?' });
    await h.user.click(within(confirm).getByRole('button', { name: 'Excluir' }));
    expect(
      await within(confirm).findByText(/Esta categoria é usada por um recorrente/),
    ).toBeVisible();
  });
});
