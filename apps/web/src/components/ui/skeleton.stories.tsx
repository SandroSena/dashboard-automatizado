import type { Meta, StoryObj } from '@storybook/react-vite';
import { ReducedMotion } from '@/stories/story-helpers';
import {
  Skeleton,
  SkeletonBars,
  SkeletonHBars,
  SkeletonKpi,
  SkeletonLineChart,
  SkeletonLines,
} from './skeleton';

const meta = {
  title: 'UI/Skeleton',
  component: Skeleton,
} satisfies Meta<typeof Skeleton>;

export default meta;
type Story = StoryObj<typeof meta>;

function Formas() {
  return (
    <div className="grid max-w-4xl grid-cols-1 gap-8 tablet:grid-cols-2">
      <div>
        <p className="mb-2 text-overline text-text-subtle uppercase">Linhas</p>
        <SkeletonLines />
      </div>
      <div>
        <p className="mb-2 text-overline text-text-subtle uppercase">KPI</p>
        <SkeletonKpi />
      </div>
      <div>
        <p className="mb-2 text-overline text-text-subtle uppercase">Gráfico de linha</p>
        <SkeletonLineChart />
      </div>
      <div>
        <p className="mb-2 text-overline text-text-subtle uppercase">Barras</p>
        <SkeletonBars />
      </div>
      <div className="tablet:col-span-2">
        <p className="mb-2 text-overline text-text-subtle uppercase">Barras horizontais</p>
        <SkeletonHBars />
      </div>
    </div>
  );
}

export const Todas: Story = { render: () => <Formas /> };

export const Escuro: Story = { globals: { theme: 'dark' }, render: () => <Formas /> };

export const Mobile: Story = {
  globals: { viewport: { value: 'mobile360', isRotated: false } },
  render: () => <Formas />,
};

export const MovimentoReduzido: Story = {
  name: 'Movimento reduzido (sem pulso)',
  render: () => (
    <ReducedMotion>
      <Formas />
    </ReducedMotion>
  ),
};
