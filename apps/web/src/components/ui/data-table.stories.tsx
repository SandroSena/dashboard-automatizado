import type { Meta, StoryObj } from '@storybook/react-vite';
import { Plus } from 'lucide-react';
import { fn } from 'storybook/test';
import { topExpenses, type TopExpense } from '@/stories/fixtures';
import { topExpenseColumns } from '@/stories/table-columns';
import { Button } from './button';
import { DataTable } from './data-table';
import { EmptyState } from './empty-state';

function TopExpensesTable(props: { rows?: readonly TopExpense[] }) {
  return (
    <DataTable
      caption="Maiores gastos de novembro"
      captionHidden
      columns={topExpenseColumns}
      rows={props.rows ?? topExpenses}
      getRowId={(r) => r.id}
      empty={
        <EmptyState
          title="Nenhum gasto em novembro"
          description="Seus maiores gastos do mês aparecem aqui."
          action={
            <Button icon={<Plus aria-hidden="true" />} onClick={fn()}>
              Lance seu primeiro gasto
            </Button>
          }
        />
      }
    />
  );
}

const meta = {
  title: 'UI/DataTable',
  component: TopExpensesTable,
  decorators: [
    (Story) => (
      <div className="max-w-2xl">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof TopExpensesTable>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Padrao: Story = { name: 'Padrão' };

export const Vazia: Story = { args: { rows: [] } };

export const Escuro: Story = { globals: { theme: 'dark' } };

export const MobileLista: Story = {
  name: 'Mobile (vira lista)',
  globals: { viewport: { value: 'mobile360', isRotated: false } },
};
