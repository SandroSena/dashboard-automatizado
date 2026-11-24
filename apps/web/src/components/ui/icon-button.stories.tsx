import { GripVertical, Search, Settings } from 'lucide-react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn, userEvent } from 'storybook/test';
import { IconButton } from './icon-button';

const meta = {
  title: 'UI/IconButton',
  component: IconButton,
  args: { label: 'Buscar lançamentos', icon: <Search />, onClick: fn() },
  argTypes: {
    variant: { control: 'inline-radio', options: ['ghost', 'secondary'] },
    size: { control: 'inline-radio', options: ['md', 'lg'] },
  },
} satisfies Meta<typeof IconButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Padrao: Story = { name: 'Padrão' };

export const Variantes: Story = {
  render: (args) => (
    <div className="flex items-center gap-3">
      <IconButton {...args} variant="ghost" />
      <IconButton {...args} variant="secondary" label="Preferências" icon={<Settings />} />
      <IconButton {...args} size="lg" label="Buscar (toque, 40px)" />
      <IconButton {...args} label="Arrastar bloco" icon={<GripVertical />} />
      <IconButton {...args} disabled label="Desabilitado" />
    </div>
  ),
};

export const FocoComTooltip: Story = {
  name: 'Foco + tooltip',
  play: async () => {
    await userEvent.tab();
  },
};

export const Escuro: Story = { globals: { theme: 'dark' }, render: Variantes.render };
