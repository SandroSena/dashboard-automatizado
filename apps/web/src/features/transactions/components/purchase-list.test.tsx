import type { InstallmentPurchaseSummaryDto } from '@repo/shared';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { monthAxisTick } from '@/components/charts/future-months';
import { plain } from '@/test/text';
import { PurchaseList } from './purchase-list';

const item = (o: Partial<InstallmentPurchaseSummaryDto> = {}): InstallmentPurchaseSummaryDto => ({
  groupId: '0193a000-0000-7000-8000-000000000001',
  context: 'personal',
  householdId: null,
  type: 'expense',
  description: 'Seguro do carro',
  category: {
    id: '0193a000-0000-7000-8000-000000000002',
    name: 'Transporte',
    kind: 'expense',
    systemKey: 'transport',
    colorIndex: 4,
    customColor: null,
  },
  paymentMethod: 'credit',
  bank: 'nubank',
  paidByUserId: null,
  installmentTotal: 10,
  missingNumbers: [],
  totalCents: 312_900,
  paidCents: 93_870,
  remainingCents: 219_030,
  parcelCount: 10,
  paidCount: 3,
  firstDate: '2026-09-08',
  lastDate: '2027-06-08',
  periodItems: [
    {
      id: '0193a000-0000-7000-8000-000000000003',
      number: 3,
      occurredOn: '2026-11-08',
      amountCents: 31_290,
      status: 'past',
      paidByUserId: null,
    },
  ],
  next: null,
  ...o,
});

const renderList = (remainingCentsTotal: number | undefined) =>
  render(
    <PurchaseList
      items={[item()]}
      purchaseCount={1}
      remainingCentsTotal={remainingCentsTotal}
      month="2026-11"
      showContext={false}
      onOpen={vi.fn()}
    />,
  );

describe('PurchaseList (L2) — números da API', () => {
  it('linha-resumo com "Falta pagar, ao todo" (remainingCentsTotal)', () => {
    renderList(219_030);
    const summary = screen.getByText(/1 compra parcelada/).closest('p');
    expect(plain(summary?.textContent ?? '')).toContain('Falta pagar, ao todo: R$ 2.190,30');
    const row = screen.getByRole('button', { name: /^Seguro do carro, 10x/ });
    expect(row).toHaveAccessibleName(/3 de 10 já passaram/);
    expect(row).toHaveAccessibleName(/em novembro: 3\/10/);
  });

  it('carregando: skeleton no lugar do total; total 0 não aparece', () => {
    const { unmount } = renderList(undefined);
    expect(screen.queryByText(/Falta pagar, ao todo/)).not.toBeInTheDocument();
    unmount();
    renderList(0);
    expect(screen.queryByText(/Falta pagar, ao todo/)).not.toBeInTheDocument();
    expect(screen.queryByText(/R\$\s0,00/)).not.toBeInTheDocument();
  });
});

describe('Banco na compra (L2, §22)', () => {
  it('pessoal: "Nubank · Crédito" na linha e "banco Nubank" no nome acessível', () => {
    renderList(219_030);
    const row = screen.getByRole('button', { name: /^Seguro do carro, 10x/ });
    expect(row).toHaveAccessibleName(/Transporte, banco Nubank,/);
    expect(plain(row.textContent)).toContain('Nubank · , Crédito');
  });

  it('casal: sem banco', () => {
    render(
      <PurchaseList
        items={[
          item({
            context: 'household',
            householdId: '0193a000-0000-7000-8000-0000000000dd',
            bank: null,
          }),
        ]}
        purchaseCount={1}
        remainingCentsTotal={0}
        month="2026-11"
        showContext={false}
        onOpen={vi.fn()}
      />,
    );
    const row = screen.getByRole('button', { name: /^Seguro do carro, 10x/ });
    expect(row).not.toHaveAccessibleName(/banco/);
    expect(screen.queryByText('·')).toBeNull();
  });
});

describe('Ajustes do parecer (P3, P6)', () => {
  it('eixo X: meses futuros em itálico', () => {
    const Tick = monthAxisTick(new Set(['2027-01']));
    const { container } = render(
      <svg>
        <Tick x={0} y={0} payload={{ value: '2027-01' }} />
        <Tick x={10} y={0} payload={{ value: '2026-11' }} />
      </svg>,
    );
    const [future, current] = container.querySelectorAll('text');
    expect(future).toHaveClass('italic');
    expect(future).toHaveTextContent('jan/27');
    expect(current).not.toHaveClass('italic');
  });

  it('ConfirmDialog com hideCancel: só a ação principal, com o foco nela', () => {
    render(
      <ConfirmDialog
        open
        onOpenChange={vi.fn()}
        title="Sair do casal?"
        description="Ainda não dá."
        confirmLabel="Entendi"
        hideCancel
        onConfirm={vi.fn()}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Cancelar' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Entendi' })).toHaveFocus();
  });
});
