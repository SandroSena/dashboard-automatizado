import type { Meta, StoryObj } from '@storybook/react-vite';
import { MoneyFigure } from '@/components/ui/money-figure';
import { KpiStat, KpiStrip } from '@/components/ui/kpi-stat';
import { MonthGauge } from './month-gauge';
import { OverviewHero } from '@/components/dashboard/overview-hero';

const pace = {
  spentShare: 0.714,
  monthShare: 25 / 30,
  elapsedDays: 25,
  daysInMonth: 30,
  status: 'ok' as const,
};

const meta = {
  title: 'Painel/Topo (Fase 2 premium)',
  component: OverviewHero,
  args: {
    displayName: 'Sandro',
    now: new Date('2026-11-25T20:55:00Z'),
    overline: 'Novembro de 2026 · Pessoal',
    controls: null,
    figure: { label: 'Sobram até agora', cents: 356_653, negative: false },
    lede: (
      <>
        Entrou <strong className="font-semibold">R$ 12.480,00</strong> e saiu{' '}
        <strong className="font-semibold">R$ 8.913,47</strong> até agora em novembro.
      </>
    ),
    aside: (
      <MonthGauge
        month="2026-11"
        monthStatus="current"
        pace={pace}
        updatedAt="atualizado hoje, 17:55"
      />
    ),
    animateGreeting: false,
  },
} satisfies Meta<typeof OverviewHero>;

export default meta;
type Story = StoryObj<typeof meta>;

export const MesCorrente: Story = { name: 'Mês corrente (no ritmo)' };

export const SaldoNegativo: Story = {
  name: 'Saldo negativo',
  args: {
    figure: { label: 'Saldo até agora', cents: -218_097, negative: true },
    aside: (
      <MonthGauge
        month="2026-11"
        monthStatus="current"
        pace={{ ...pace, spentShare: 1.17, status: 'ahead' }}
        updatedAt="atualizado hoje, 17:55"
      />
    ),
  },
};

export const MesFechado: Story = {
  name: 'Mês fechado',
  args: {
    overline: 'Outubro de 2026 · Pessoal',
    figure: { label: 'Sobraram em outubro', cents: 574_750, negative: false },
    aside: (
      <MonthGauge
        month="2026-10"
        monthStatus="past"
        pace={{
          spentShare: 0.558,
          monthShare: 1,
          elapsedDays: 31,
          daysInMonth: 31,
          status: 'none',
        }}
      />
    ),
  },
};

export const Carregando: Story = { args: { figure: undefined, lede: undefined, aside: null } };

/** Faixa de KPIs abaixo do topo: centavos menores, fios verticais, régua em cima. */
export const FaixaDeKpis: Story = {
  name: 'Faixa de KPIs',
  render: () => (
    <KpiStrip aria-label="Resumo do mês">
      <KpiStat
        label="Gasto"
        value={{ kind: 'money', cents: 891_347 }}
        goodWhen="down"
        delta={{ value: 0.229, unit: 'percent', comparison: 'vs out/26' }}
      />
      <KpiStat
        label="Recebido"
        value={{ kind: 'money', cents: 1_248_000 }}
        delta={{ value: -0.04, unit: 'percent', comparison: 'vs out/26' }}
      />
      <KpiStat
        label="Taxa de poupança"
        value={{ kind: 'percent', ratio: 0.286 }}
        delta={{ value: -15.6, unit: 'points', comparison: 'vs out/26' }}
      />
      <KpiStat
        label="Média por dia"
        value={{ kind: 'money', cents: 34_283 }}
        goodWhen="down"
        delta={{ value: 0.243, unit: 'percent', comparison: 'vs out/26 inteiro' }}
      />
    </KpiStrip>
  ),
};

export const NumeroPrincipal: Story = {
  name: 'MoneyFigure (hero e faixa)',
  render: () => (
    <div className="@container flex flex-col gap-6">
      <p className="text-hero text-text">
        <MoneyFigure cents={356_653} variant="hero" />
      </p>
      <p className="text-stat text-text">
        <MoneyFigure cents={891_347} />
      </p>
    </div>
  ),
};
