import { Plus, Trash2 } from 'lucide-react';
import type { Meta, StoryObj } from '@storybook/react-vite';

import { fn, userEvent } from 'storybook/test';
import { Button } from './button';

const meta = {
  title: 'UI/Button',
  component: Button,
  args: { children: 'Lançar', variant: 'primary', size: 'md', onClick: fn() },
  argTypes: {
    variant: { control: 'inline-radio', options: ['primary', 'secondary', 'ghost', 'danger'] },
    size: { control: 'inline-radio', options: ['sm', 'md', 'lg'] },
  },
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Primario: Story = {
  name: 'Primário',
  args: { icon: <Plus aria-hidden="true" /> },
};

export const Variantes: Story = {
  render: (args) => (
    <div className="flex flex-wrap items-center gap-3">
      <Button {...args} variant="primary" icon={<Plus aria-hidden="true" />}>
        Lançar
      </Button>
      <Button {...args} variant="secondary">
        Cancelar
      </Button>
      <Button {...args} variant="ghost">
        Ver todos
      </Button>
      <Button {...args} variant="danger" icon={<Trash2 aria-hidden="true" />}>
        Excluir
      </Button>
    </div>
  ),
};

export const Tamanhos: Story = {
  render: (args) => (
    <div className="flex flex-wrap items-center gap-3">
      <Button {...args} size="sm">
        32px
      </Button>
      <Button {...args} size="md">
        36px
      </Button>
      <Button {...args} size="lg">
        40px
      </Button>
    </div>
  ),
};

export const Carregando: Story = { args: { loading: true, children: 'Salvando' } };

export const Desabilitado: Story = {
  render: (args) => (
    <div className="flex flex-wrap items-center gap-3">
      {(['primary', 'secondary', 'ghost', 'danger'] as const).map((v) => (
        <Button key={v} {...args} variant={v} disabled>
          {v}
        </Button>
      ))}
    </div>
  ),
};

export const Foco: Story = {
  name: 'Foco (teclado)',
  play: async () => {
    await userEvent.tab();
  },
};

export const Escuro: Story = { globals: { theme: 'dark' }, render: Variantes.render };

function DangerStates(args: Parameters<typeof Button>[0]) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button {...args} variant="danger" icon={<Trash2 aria-hidden="true" />}>
        Excluir
      </Button>
      <Button {...args} variant="danger" loading>
        Excluindo
      </Button>
      <Button {...args} variant="danger" disabled>
        Excluir
      </Button>
    </div>
  );
}

export const Danger: Story = {
  name: 'Danger (claro)',
  globals: { theme: 'light' },
  render: (args) => <DangerStates {...args} />,
};

export const DangerEscuro: Story = {
  name: 'Danger (escuro)',
  globals: { theme: 'dark' },
  render: (args) => <DangerStates {...args} />,
};
