import type { Meta, StoryObj } from '@storybook/react-vite';
import { MoneyText } from './money-text';

const meta = {
  title: 'UI/MoneyText',
  component: MoneyText,
  args: { cents: 356_653, sign: 'auto', tone: 'neutral', compact: false },
  argTypes: {
    sign: { control: 'inline-radio', options: ['auto', 'always', 'none'] },
    tone: { control: 'inline-radio', options: ['neutral', 'semantic'] },
  },
  render: (args) => <MoneyText {...args} className="text-kpi opsz-kpi" />,
} satisfies Meta<typeof MoneyText>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Padrao: Story = { name: 'Padrão' };

export const Despesa: Story = { args: { cents: -240_000 } };

export const Semantico: Story = {
  name: 'Semântico (receita e despesa)',
  render: () => (
    <div className="flex flex-col gap-2 text-lead">
      <MoneyText cents={1_248_000} sign="always" tone="semantic" />
      <MoneyText cents={-891_347} tone="semantic" />
      <MoneyText cents={0} sign="always" tone="semantic" />
    </div>
  ),
};

export const Compacto: Story = {
  name: 'Compacto (eixos)',
  render: () => (
    <ul className="flex flex-col gap-1 text-body">
      {[1_500_000, 125_000, 340_000_000, -750_000].map((c) => (
        <li key={c}>
          <MoneyText cents={c} compact />
        </li>
      ))}
    </ul>
  ),
};

export const ColunaTabular: Story = {
  name: 'Coluna tabular',
  render: () => (
    <div className="flex w-48 flex-col items-end gap-1 text-lead">
      {[-240_000, -48_632, -111_111, -399_743].map((c) => (
        <MoneyText key={c} cents={c} />
      ))}
    </div>
  ),
};

export const Escuro: Story = {
  globals: { theme: 'dark' },
  render: Semantico.render,
};
