import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { SegmentedFilter } from './segmented-filter';

const OPTIONS = [
  { value: 'todos', label: 'Todos' },
  { value: 'despesas', label: 'Despesas' },
  { value: 'receitas', label: 'Receitas' },
  { value: 'parcelados', label: 'Só parcelados' },
] as const;

type Value = (typeof OPTIONS)[number]['value'];

function Demo() {
  const [value, setValue] = useState<Value>('todos');
  return (
    <SegmentedFilter label="Mostrar" options={OPTIONS} value={value} onValueChange={setValue} />
  );
}

/** Filtro de Lançamentos/Categorias (Fase 3 premium): a pílula desliza entre as opções. */
const meta = {
  title: 'UI/SegmentedFilter',
  component: Demo,
} satisfies Meta<typeof Demo>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Padrao: Story = { name: 'Padrão' };
export const Escuro: Story = { globals: { theme: 'dark' } };
export const Mobile: Story = { globals: { viewport: { value: 'mobile360', isRotated: false } } };
