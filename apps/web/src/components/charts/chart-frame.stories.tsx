import { GripVertical, Plus } from 'lucide-react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { IconButton } from '@/components/ui/icon-button';
import { MoneyText } from '@/components/ui/money-text';
import { formatMonthAxis } from '@/lib/format';
import { CashFlowChart, MonthlyEvolutionChart } from '@/stories/example-charts';
import { categories, monthlyEvolution } from '@/stories/fixtures';
import { CategoryBars } from './category-bars';
import { ChartFrame } from './chart-frame';
import { seriesColor } from './chart-theme';

const evolutionTable = (
  <DataTable
    caption="Recebido e gasto por mês"
    captionHidden
    rows={monthlyEvolution}
    getRowId={(r) => r.month}
    columns={[
      { id: 'month', header: 'Mês', cell: (r) => formatMonthAxis(r.month), mobile: 'primary' },
      {
        id: 'received',
        header: 'Recebido',
        align: 'right',
        cell: (r) => <MoneyText cents={r.received} />,
        mobile: 'secondary',
      },
      {
        id: 'spent',
        header: 'Gasto',
        align: 'right',
        cell: (r) => <MoneyText cents={r.spent} />,
        mobile: 'value',
      },
    ]}
  />
);

const meta = {
  title: 'Charts/ChartFrame',
  component: ChartFrame,
  args: {
    title: 'Evolução mensal',
    subtitle: 'Recebido e gasto nos últimos 12 meses',
    summary:
      'Nos últimos 12 meses o recebido ficou entre R$ 11,8 mil e R$ 14 mil e o gasto entre R$ 8,5 mil e R$ 10,3 mil. Em novembro: recebido R$ 12,5 mil, gasto R$ 8,9 mil.',
    legend: [
      { label: 'Recebido', color: seriesColor.income, shape: 'line' },
      { label: 'Gasto', color: seriesColor.expense, shape: 'line' },
    ],
    table: evolutionTable,
    skeleton: 'line',
    onRetry: fn(),
    children: <MonthlyEvolutionChart />,
  },
  argTypes: { state: { control: 'inline-radio', options: ['ready', 'loading', 'empty', 'error'] } },
  decorators: [
    (Story) => (
      <div className="max-w-3xl">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ChartFrame>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Linha: Story = { name: 'Linha (Recharts)' };

export const VerTabela: Story = { name: 'Ver tabela', args: { defaultView: 'table' } };

export const Carregando: Story = { args: { state: 'loading' } };

export const Vazio: Story = {
  args: {
    state: 'empty',
    empty: {
      title: 'Ainda não há meses para comparar',
      description: 'Lance seus gastos e recebimentos para ver a evolução.',
      action: (
        <Button icon={<Plus aria-hidden="true" />} onClick={fn()}>
          Lance seu primeiro gasto
        </Button>
      ),
    },
  },
};

export const Erro: Story = { args: { state: 'error' } };

export const FluxoDeCaixa: Story = {
  name: 'Barras divergentes + linha',
  args: {
    title: 'Fluxo de caixa',
    subtitle: 'Últimos 6 meses',
    summary:
      'Saldo positivo em todos os 6 meses; menor em junho (R$ 2,7 mil), maior em julho (R$ 4,8 mil).',
    legend: [
      { label: 'Recebido', color: seriesColor.income, shape: 'square' },
      { label: 'Gasto', color: seriesColor.expense, shape: 'square' },
      { label: 'Saldo', color: seriesColor.balance, shape: 'line' },
    ],
    legendPlacement: 'bottom',
    table: undefined,
    skeleton: 'bars',
    actions: <IconButton label="Arrastar bloco" icon={<GripVertical />} />,
    children: <CashFlowChart />,
  },
};

export const BarrasHorizontais: Story = {
  name: 'Barras horizontais (HTML)',
  args: {
    title: 'Para onde foi o dinheiro',
    subtitle: 'R$ 8.913,47 em 8 categorias',
    summary: 'Moradia é a maior categoria (32,0%), seguida de Outros (17,9%) e Mercado (15,1%).',
    legend: undefined,
    skeleton: 'hbars',
    table: undefined,
    children: <CategoryBars items={categories} />,
  },
};

export const Escuro: Story = { globals: { theme: 'dark' } };

export const Mobile: Story = {
  name: 'Mobile 360',
  globals: { viewport: { value: 'mobile360', isRotated: false } },
};
