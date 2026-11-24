import { CalendarDays } from 'lucide-react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { Select } from './select';

const months = [
  { value: '2026-11', label: 'novembro de 2026' },
  { value: '2026-10', label: 'outubro de 2026' },
  { value: '2026-09', label: 'setembro de 2026' },
  { value: '2026-08', label: 'agosto de 2026' },
];

const meta = {
  title: 'UI/Select',
  component: Select,
  args: {
    label: 'Mês',
    options: months,
    defaultValue: '2026-11',
    onValueChange: fn(),
    icon: <CalendarDays className="size-4" />,
    className: 'w-56',
  },
} satisfies Meta<typeof Select>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Padrao: Story = { name: 'Padrão' };

export const RotuloOculto: Story = {
  name: 'Rótulo oculto (cabeçalho)',
  args: { labelHidden: true },
};

export const ComPlaceholder: Story = {
  name: 'Com placeholder',
  args: { defaultValue: undefined, placeholder: 'Escolha o mês', icon: undefined },
};

export const ComErro: Story = {
  name: 'Com erro',
  args: {
    defaultValue: undefined,
    placeholder: 'Escolha a categoria',
    error: 'Escolha uma categoria.',
  },
};

export const Desabilitado: Story = { args: { disabled: true } };

export const Escuro: Story = { globals: { theme: 'dark' } };

export const Mobile: Story = {
  args: { size: 'lg', className: 'w-full' },
  globals: { viewport: { value: 'mobile360', isRotated: false } },
};
