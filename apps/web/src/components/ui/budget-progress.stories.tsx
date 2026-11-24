import type { Meta, StoryObj } from '@storybook/react-vite';
import { budgets } from '@/stories/fixtures';
import { BudgetProgress } from './budget-progress';

const meta = {
  title: 'UI/BudgetProgress',
  component: BudgetProgress,
  args: { ...budgets[3] },
  decorators: [
    (Story) => (
      <div className="max-w-md">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof BudgetProgress>;

export default meta;
type Story = StoryObj<typeof meta>;

export const DentroDoOrcamento: Story = { name: 'Dentro do orçamento (< 80%)' };

export const PertoDoLimite: Story = { name: 'Perto do limite (80–100%)', args: { ...budgets[1] } };

export const Estourado: Story = { name: 'Estourado (> 100%)', args: { ...budgets[0] } };

function Lista() {
  return (
    <div className="flex flex-col gap-4">
      {budgets.map(({ id, ...b }) => (
        <BudgetProgress key={id} {...b} />
      ))}
    </div>
  );
}

export const Todas: Story = { name: 'Todas as faixas', render: () => <Lista /> };

export const Escuro: Story = { globals: { theme: 'dark' }, render: () => <Lista /> };

export const Mobile: Story = {
  globals: { viewport: { value: 'mobile360', isRotated: false } },
  render: () => <Lista />,
};
