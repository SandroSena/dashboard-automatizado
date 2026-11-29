import type { TransactionDto } from '@repo/shared';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { plain } from '@/test/text';
import { TransactionList } from './transaction-list';

const DAY = '2026-11-20';
let seq = 0;
const tx = (o: Partial<TransactionDto> = {}): TransactionDto => {
  seq += 1;
  return {
    id: `0193a000-0000-7000-8000-${String(seq).padStart(12, '0')}`,
    context: 'personal',
    householdId: null,
    type: 'expense',
    amountCents: 10_000,
    occurredOn: DAY,
    description: `Lançamento ${String(seq)}`,
    paymentMethod: 'pix',
    bank: 'nubank',
    category: {
      id: '0193a000-0000-7000-8000-0000000000aa',
      name: 'Mercado',
      kind: 'expense',
      systemKey: 'groceries',
      colorIndex: 2,
      customColor: null,
    },
    paidByUserId: null,
    createdByUserId: '0193a000-0000-7000-8000-0000000000bb',
    installment: null,
    recurringId: null,
    ...o,
  };
};

const income = (cents: number) =>
  tx({
    type: 'income',
    amountCents: cents,
    paymentMethod: 'transfer',
    category: {
      id: '0193a000-0000-7000-8000-0000000000cc',
      name: 'Salário',
      kind: 'income',
      systemKey: 'salary',
      colorIndex: null,
      customColor: null,
    },
  });

function renderList(
  items: TransactionDto[],
  props: Partial<Parameters<typeof TransactionList>[0]> = {},
) {
  render(
    <TransactionList
      items={items}
      today="2026-11-26"
      members={[]}
      showContext={false}
      onOpen={vi.fn()}
      {...props}
    />,
  );
  return plain(document.querySelector('[data-day-sum]')?.textContent ?? '');
}

describe('Soma do dia (Lançamentos)', () => {
  it('"Todos" com receita e despesa: "saiu R$ X · entrou R$ Y", sem líquido sem nome', () => {
    const sum = renderList([
      tx({ amountCents: 4_590 }),
      tx({ amountCents: 28_000 }),
      income(148_000),
    ]);
    expect(sum).toBe('Soma do dia: saiu R$ 325,90 · , entrou R$ 1.480,00');
    expect(sum).not.toMatch(/[+−]R\$/);
  });

  it('"Todos" com um tipo só: só esse valor', () => {
    expect(renderList([tx({ amountCents: 4_590 }), tx({ amountCents: 1_000 })])).toBe(
      'Soma do dia: saiu R$ 55,90',
    );
  });

  it('"Todos" só com receita: "entrou R$ Y"', () => {
    expect(renderList([income(200_000)])).toBe('Soma do dia: entrou R$ 2.000,00');
  });

  it('filtro "Despesas" ou "Receitas": um valor só', () => {
    expect(renderList([tx({ amountCents: 4_590 })], { typeFilter: 'expense' })).toBe(
      'Soma do dia: −R$ 45,90',
    );
  });

  it('filtro "Receitas": um valor só, com "+"', () => {
    expect(renderList([income(148_000)], { typeFilter: 'income' })).toBe(
      'Soma do dia: +R$ 1.480,00',
    );
  });

  it('"Pessoal e casal": o casal entra pelo total e o rótulo diz isso (visível e leitor de tela)', () => {
    const sum = renderList(
      [
        tx({ amountCents: 4_590 }),
        tx({
          context: 'household',
          householdId: '0193a000-0000-7000-8000-0000000000dd',
          amountCents: 10_000,
          paidByUserId: '0193a000-0000-7000-8000-0000000000bb',
        }),
      ],
      { showContext: true },
    );
    expect(sum).toContain('saiu R$ 145,90');
    // A nota visível fica uma vez só, no alto da lista (não quebra a soma de cada dia em 360)…
    expect(sum).not.toContain('(casal pelo total)');
    expect(screen.getByText(/despesas do casal pelo valor total\./)).toBeVisible();
    // …e o leitor de tela ouve a informação em cada dia.
    expect(sum).toContain(', com as despesas do casal pelo valor total');
  });

  it('só pessoais no dia: a soma do dia não repete a nota do casal', () => {
    expect(renderList([tx({ amountCents: 4_590 })], { showContext: true })).toBe(
      'Soma do dia: saiu R$ 45,90',
    );
  });

  it('fora de "Pessoal e casal" não há nota no alto da lista', () => {
    renderList([tx({ amountCents: 4_590 })]);
    expect(screen.queryByText(/despesas do casal pelo valor total\./)).toBeNull();
  });

  it('dia incompleto da paginação: sem soma', () => {
    renderList([tx()], { hasMore: true });
    expect(document.querySelector('[data-day-sum]')).toBeNull();
  });
});

describe('Banco na linha (L2, §22)', () => {
  const rowOf = (name: RegExp) => screen.getAllByRole('button', { name })[0];

  it('pessoal: "Nubank · Pix", banco antes do pagamento, só texto', () => {
    renderList([tx({ description: 'iFood', bank: 'nubank', paymentMethod: 'pix' })]);
    const row = rowOf(/^iFood/);
    expect(plain(row?.textContent ?? '')).toContain('Nubank · , Pix');
    expect(row).toHaveAccessibleName(/banco ?Nubank, ?Pix/);
    // O "·" é decorativo (o leitor de tela ouve a vírgula).
    expect(screen.getAllByText('·')[0]).toHaveAttribute('aria-hidden', 'true');
  });

  it('pessoal sem forma de pagamento: só o banco ("Outros" vira "Outro banco" — auditoria B8)', () => {
    renderList([tx({ description: 'Padaria', bank: 'other', paymentMethod: null })]);
    expect(plain(rowOf(/^Padaria/)?.textContent ?? '')).toContain('Outro banco');
    expect(screen.queryByText('·')).toBeNull();
  });

  it('pessoal antigo sem banco: nada escrito (a não ser com o filtro "Sem banco")', () => {
    renderList([tx({ description: 'Antigo', bank: null, paymentMethod: 'debit' })]);
    expect(screen.queryByText('Sem banco')).toBeNull();
    expect(plain(rowOf(/^Antigo/)?.textContent ?? '')).toContain('Débito');
  });

  it('com o filtro "Sem banco": o antigo diz "Sem banco" em itálico', () => {
    renderList([tx({ description: 'Antigo', bank: null, paymentMethod: 'debit' })], {
      showNoBank: true,
    });
    expect(screen.getAllByText('Sem banco')[0]).toHaveClass('italic');
  });

  it('casal: sem banco, como antes (quem pagou · forma de pagamento)', () => {
    renderList([
      tx({
        description: 'Cinema',
        context: 'household',
        householdId: '0193a000-0000-7000-8000-0000000000dd',
        bank: null,
        paymentMethod: 'credit',
        paidByUserId: '0193a000-0000-7000-8000-0000000000bb',
      }),
    ]);
    const row = rowOf(/^Cinema/);
    expect(row).not.toHaveAccessibleName(/banco/);
    expect(plain(row?.textContent ?? '')).toContain('Crédito');
  });
});

describe('Nome lido da linha (leitor de tela)', () => {
  it('fala banco e pagamento uma vez, sem o "·" visual, e a parcela por extenso', () => {
    renderList([
      tx({
        description: 'Fone de ouvido',
        bank: 'nubank',
        paymentMethod: 'credit',
        installment: { groupId: '0193a000-0000-7000-8000-0000000000dd', number: 2, total: 3 },
      }),
    ]);
    const name = screen.getByRole('button', { name: /Fone de ouvido/ }).getAttribute('aria-label');
    expect(name).not.toContain('·');
    expect(name?.match(/Nubank/g)).toHaveLength(1);
    expect(name?.match(/Crédito/g)).toHaveLength(1);
    expect(name).toMatch(/^Fone de ouvido, parcela 2 de 3, Mercado, banco Nubank, Crédito, R\$/);
  });
});
