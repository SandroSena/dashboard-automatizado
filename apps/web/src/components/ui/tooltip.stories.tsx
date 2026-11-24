import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from './button';
import { Tooltip } from './tooltip';

const meta = {
  title: 'UI/Tooltip',
  component: Tooltip,
  args: {
    content: 'Lançamentos do casal são divididos 50/50',
    children: <Button variant="secondary">Passe o mouse ou foque</Button>,
  },
  parameters: { layout: 'centered' },
} satisfies Meta<typeof Tooltip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Padrao: Story = { name: 'Padrão' };

export const Aberto: Story = { args: { open: true } };

export const Escuro: Story = { args: { open: true }, globals: { theme: 'dark' } };
