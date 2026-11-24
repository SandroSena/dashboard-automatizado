import type { Meta, StoryObj } from '@storybook/react-vite';
import { KpiStat, KpiStrip } from './kpi-stat';

const meta = {
  title: 'UI/KpiStat',
  component: KpiStat,
  args: {
    label: 'Saldo do mês',
    value: { kind: 'money', cents: 356_653 },
    delta: { value: -0.194, unit: 'percent', comparison: 'vs out/26' },
    goodWhen: 'up',
  },
} satisfies Meta<typeof KpiStat>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Padrao: Story = { name: 'Padrão' };

export const GastoSubiu: Story = {
  name: 'Gasto subiu (ruim)',
  args: {
    label: 'Gasto',
    value: { kind: 'money', cents: 891_347 },
    delta: { value: 0.042, unit: 'percent', comparison: 'vs out/26' },
    goodWhen: 'down',
  },
};

export const Percentual: Story = {
  args: {
    label: 'Taxa de poupança',
    value: { kind: 'percent', ratio: 0.286 },
    delta: { value: -5.5, unit: 'points', comparison: 'vs out/26' },
  },
};

export const SemReceita: Story = {
  name: 'Sem receita ("—")',
  args: { label: 'Taxa de poupança', value: { kind: 'percent', ratio: null }, delta: undefined },
};

export const ComSparkline: Story = {
  name: 'Com sparkline',
  args: { sparkline: [270_000, 480_000, 450_000, 380_000, 445_000, 356_653] },
};

export const Carregando: Story = { args: { loading: true } };

function Faixa() {
  return (
    <KpiStrip>
      <KpiStat
        label="Saldo do mês"
        value={{ kind: 'money', cents: 356_653 }}
        delta={{ value: -0.194, unit: 'percent', comparison: 'vs out/26' }}
      />
      <KpiStat
        label="Gasto"
        value={{ kind: 'money', cents: 891_347 }}
        delta={{ value: 0.042, unit: 'percent', comparison: 'vs out/26' }}
        goodWhen="down"
      />
      <KpiStat
        label="Recebido"
        value={{ kind: 'money', cents: 1_248_000 }}
        delta={{ value: -0.039, unit: 'percent', comparison: 'vs out/26' }}
      />
      <KpiStat
        label="Taxa de poupança"
        value={{ kind: 'percent', ratio: 0.286 }}
        delta={{ value: -5.5, unit: 'points', comparison: 'vs out/26' }}
      />
    </KpiStrip>
  );
}

export const FaixaDeKpis: Story = {
  name: 'Faixa de KPIs',
  parameters: { layout: 'fullscreen' },
  render: () => (
    <div className="p-6">
      <Faixa />
    </div>
  ),
};

export const FaixaEscuro: Story = {
  name: 'Faixa de KPIs (escuro)',
  globals: { theme: 'dark' },
  parameters: { layout: 'fullscreen' },
  render: FaixaDeKpis.render,
};

export const FaixaMobile: Story = {
  name: 'Faixa de KPIs (mobile 360)',
  globals: { viewport: { value: 'mobile360', isRotated: false } },
  render: () => <Faixa />,
};
