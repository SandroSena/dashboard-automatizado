import { DescriptionCell, type DataTableColumn } from '@/components/ui/data-table';
import { MoneyText } from '@/components/ui/money-text';
import { formatDateShort } from '@/lib/format';
import type { TopExpense } from './fixtures';

/** Colunas de "Maiores gastos" usadas nas stories (DataTable e composição). */
export const topExpenseColumns: readonly DataTableColumn<TopExpense>[] = [
  {
    id: 'date',
    header: 'Data',
    cell: (r) => <span className="text-text-subtle tabular-nums">{formatDateShort(r.date)}</span>,
    sortValue: (r) => r.date,
    mobile: 'secondary',
    className: 'w-20',
  },
  {
    id: 'description',
    header: 'Descrição',
    cell: (r) => (
      <DescriptionCell description={r.description} category={r.category} color={r.color} />
    ),
    mobile: 'primary',
    truncate: true,
  },
  {
    id: 'payment',
    header: 'Pagamento',
    cell: (r) => <span className="text-text-subtle">{r.payment}</span>,
    mobile: 'secondary',
    visibleFrom: 'wide',
  },
  {
    id: 'value',
    header: 'Valor',
    align: 'right',
    cell: (r) => <MoneyText cents={r.cents} />,
    sortValue: (r) => r.cents,
    mobile: 'value',
  },
];
