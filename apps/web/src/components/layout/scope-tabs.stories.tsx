import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { userEvent } from 'storybook/test';
import { ScopeTabs, type Scope, type ScopeTabsProps } from './scope-tabs';

function Controlled(props: Omit<ScopeTabsProps, 'value' | 'onValueChange'> & { initial?: Scope }) {
  const [scope, setScope] = useState<Scope>(props.initial ?? 'personal');
  return <ScopeTabs {...props} value={scope} onValueChange={setScope} />;
}

const meta = {
  title: 'Layout/ScopeTabs',
  component: Controlled,
  args: { variant: 'underline' },
  argTypes: { variant: { control: 'inline-radio', options: ['underline', 'segmented'] } },
} satisfies Meta<typeof Controlled>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Sublinhado: Story = { name: 'Sublinhado (desktop)' };

export const CasalAtivo: Story = { name: 'Casal ativo', args: { initial: 'couple' } };

export const Foco: Story = {
  name: 'Foco (teclado; setas trocam)',
  play: async () => {
    await userEvent.tab();
  },
};

export const Segmentado: Story = {
  name: 'Segmentado (mobile 360)',
  args: { variant: 'segmented', initial: 'couple' },
  globals: { viewport: { value: 'mobile360', isRotated: false } },
};

export const Escuro: Story = {
  globals: { theme: 'dark' },
  render: () => (
    <div className="flex max-w-sm flex-col gap-6">
      <Controlled />
      <Controlled variant="segmented" initial="couple" />
    </div>
  ),
};

export const CasalIndisponivel: Story = {
  name: 'Casal indisponível (sem casal; foco mostra a dica)',
  args: { coupleDisabledReason: 'Disponível quando você fizer parte de um casal.' },
  play: async () => {
    await userEvent.tab();
    await userEvent.keyboard('{ArrowRight}');
  },
};
