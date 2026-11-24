import { Plus, ReceiptText } from 'lucide-react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { Button } from './button';
import { EmptyState } from './empty-state';

const meta = {
  title: 'UI/EmptyState',
  component: EmptyState,
  args: {
    title: 'Nenhum gasto em novembro',
    description: 'Quando você lançar um gasto — pelo botão ou pelo Claude — ele aparece aqui.',
    icon: <ReceiptText />,
    action: (
      <Button icon={<Plus aria-hidden="true" />} onClick={fn()}>
        Lance seu primeiro gasto
      </Button>
    ),
  },
} satisfies Meta<typeof EmptyState>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Padrao: Story = { name: 'Padrão' };

export const SemIcone: Story = { name: 'Sem ícone', args: { icon: undefined } };

export const Escuro: Story = { globals: { theme: 'dark' } };

export const Mobile: Story = { globals: { viewport: { value: 'mobile360', isRotated: false } } };
