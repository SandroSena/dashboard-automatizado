import { CalendarDays } from 'lucide-react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { CategoryBars } from '@/components/charts/category-bars';
import { ChartFrame } from '@/components/charts/chart-frame';
import { seriesColor } from '@/components/charts/chart-theme';
import { AppHeader } from '@/components/layout/app-header';
import { EditorialNote, PageHeadline } from '@/components/layout/page-headline';
import { ScopeTabs } from '@/components/layout/scope-tabs';
import { BudgetProgress } from '@/components/ui/budget-progress';
import { DataTable } from '@/components/ui/data-table';
import { KpiStat, KpiStrip } from '@/components/ui/kpi-stat';
import { MoneyText } from '@/components/ui/money-text';
import { SectionBlock } from '@/components/ui/section-header';
import { Select } from '@/components/ui/select';
import { DESKTOP_QUERY, useMediaQuery } from '@/hooks/use-media-query';
import { formatTime } from '@/lib/format';
import { CashFlowChart, MonthlyEvolutionChart } from './example-charts';
import {
  budgets,
  categories,
  kpis,
  sessionUser,
  storyNow,
  topExpenses,
  updatedAt,
} from './fixtures';
import { useStoryHeaderProps } from './story-helpers';
import { topExpenseColumns } from './table-columns';

function DashboardPessoal({ accountOpen = false }: { accountOpen?: boolean }) {
  const header = useStoryHeaderProps();
  const desktop = useMediaQuery(DESKTOP_QUERY, true);
  const cmp = kpis.comparison;

  return (
    <div className="min-h-dvh bg-bg pb-16 text-text desktop:pb-0">
      <AppHeader {...header} account={{ ...header.account, defaultOpen: accountOpen }} />
      <main
        id="conteudo"
        className="mx-auto flex max-w-(--layout-max-width) flex-col gap-8 px-(--layout-gutter) py-6 desktop:gap-10 desktop:py-10"
      >
        <PageHeadline
          displayName={sessionUser.displayName}
          now={storyNow}
          overline="Novembro de 2026 · Pessoal"
          lead={
            <>
              Você guardou <strong className="font-semibold">R$ 3.566,53</strong> —{' '}
              <strong className="font-semibold">28,6%</strong> do que recebeu. Restaurantes passou
              do orçamento.
            </>
          }
          aside={
            <>
              <Select
                label="Mês"
                labelHidden
                options={[
                  { value: '2026-11', label: 'novembro de 2026' },
                  { value: '2026-10', label: 'outubro de 2026' },
                ]}
                defaultValue="2026-11"
                icon={<CalendarDays className="size-4" />}
                className="w-52"
              />
              <EditorialNote>atualizado hoje, {formatTime(updatedAt)}</EditorialNote>
            </>
          }
        />

        {desktop ? null : (
          <ScopeTabs
            variant="segmented"
            value={header.scope}
            onValueChange={header.onScopeChange}
            controls="conteudo"
          />
        )}

        <KpiStrip aria-label="Resumo do mês">
          <KpiStat
            label="Saldo do mês"
            value={{ kind: 'money', cents: kpis.balance.cents }}
            delta={{ value: kpis.balance.delta, unit: 'percent', comparison: cmp }}
          />
          <KpiStat
            label="Gasto"
            value={{ kind: 'money', cents: kpis.spent.cents }}
            delta={{ value: kpis.spent.delta, unit: 'percent', comparison: cmp }}
            goodWhen="down"
          />
          <KpiStat
            label="Recebido"
            value={{ kind: 'money', cents: kpis.received.cents }}
            delta={{ value: kpis.received.delta, unit: 'percent', comparison: cmp }}
          />
          <KpiStat
            label="Taxa de poupança"
            value={{ kind: 'percent', ratio: kpis.savingsRate.ratio }}
            delta={{ value: kpis.savingsRate.deltaPoints, unit: 'points', comparison: cmp }}
          />
        </KpiStrip>

        <div className="grid grid-cols-1 gap-8 desktop:grid-cols-12 desktop:gap-12">
          <ChartFrame
            className="desktop:col-span-7"
            title="Evolução mensal"
            subtitle="Recebido e gasto nos últimos 12 meses"
            summary="Nos últimos 12 meses o recebido ficou entre R$ 11,8 mil e R$ 14 mil e o gasto entre R$ 8,5 mil e R$ 10,3 mil. Em novembro: recebido R$ 12,5 mil, gasto R$ 8,9 mil."
            legend={[
              { label: 'Recebido', color: seriesColor.income, shape: 'line' },
              { label: 'Gasto', color: seriesColor.expense, shape: 'line' },
            ]}
          >
            <MonthlyEvolutionChart />
          </ChartFrame>
          <ChartFrame
            className="desktop:col-span-5"
            title="Para onde foi o dinheiro"
            subtitle="R$ 8.913,47 em 8 categorias"
            summary="Moradia é a maior categoria (32,0%), seguida de Outros (17,9%) e Mercado (15,1%)."
            skeleton="hbars"
            table={
              <DataTable
                caption="Gasto por categoria"
                captionHidden
                rows={categories}
                getRowId={(c) => c.id}
                columns={[
                  { id: 'name', header: 'Categoria', cell: (c) => c.name, mobile: 'primary' },
                  {
                    id: 'value',
                    header: 'Valor',
                    align: 'right',
                    cell: (c) => <MoneyText cents={c.cents} />,
                    mobile: 'value',
                  },
                ]}
              />
            }
          >
            <CategoryBars items={categories} />
          </ChartFrame>
        </div>

        {/* 2ª linha (revisão §14): wide 4/5/3; 1024–1439 Fluxo 6 + Orçamento 6 e Maiores gastos 12. */}
        <div className="grid grid-cols-1 gap-8 desktop:grid-cols-12 desktop:gap-12">
          <ChartFrame
            className="desktop:col-span-6 wide:col-span-4"
            title="Fluxo de caixa"
            subtitle="Últimos 6 meses"
            summary="Saldo positivo em todos os 6 meses; menor em junho (R$ 2,7 mil), maior em julho (R$ 4,8 mil)."
            skeleton="bars"
            legendPlacement="bottom"
            legend={[
              { label: 'Recebido', color: seriesColor.income, shape: 'square' },
              { label: 'Gasto', color: seriesColor.expense, shape: 'square' },
              { label: 'Saldo', color: seriesColor.balance, shape: 'line' },
            ]}
          >
            <CashFlowChart />
          </ChartFrame>
          <SectionBlock
            className="desktop:order-last desktop:col-span-12 wide:order-none wide:col-span-5"
            title="Maiores gastos"
            subtitle="Novembro"
          >
            <DataTable
              caption="Maiores gastos de novembro"
              captionHidden
              columns={topExpenseColumns}
              rows={topExpenses}
              getRowId={(r) => r.id}
            />
          </SectionBlock>
          <SectionBlock
            className="desktop:col-span-6 wide:col-span-3"
            title="Orçamento x realizado"
            subtitle="2 categorias pedem atenção"
          >
            <div className="flex flex-col gap-4">
              {budgets.map(({ id, ...b }) => (
                <BudgetProgress key={id} {...b} />
              ))}
            </div>
          </SectionBlock>
        </div>
      </main>
    </div>
  );
}

const meta = {
  title: 'Composição/Dashboard pessoal',
  component: DashboardPessoal,
  parameters: { layout: 'fullscreen' },
  globals: { viewport: { value: 'desktop1440', isRotated: false } },
} satisfies Meta<typeof DashboardPessoal>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Claro: Story = { globals: { theme: 'light' } };

export const Escuro: Story = { globals: { theme: 'dark' } };

export const EscuroMenuAberto: Story = {
  name: 'Escuro com menu da conta aberto',
  args: { accountOpen: true },
  globals: { theme: 'dark' },
};

export const Mobile: Story = {
  name: 'Mobile 360',
  globals: { theme: 'light', viewport: { value: 'mobile360', isRotated: false } },
};

export const MobileEscuro: Story = {
  name: 'Mobile 360 (escuro)',
  globals: { theme: 'dark', viewport: { value: 'mobile360', isRotated: false } },
};
