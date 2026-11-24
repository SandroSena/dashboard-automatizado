import { GripVertical } from 'lucide-react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { IconButton } from './icon-button';
import { SectionBlock, SectionHeader } from './section-header';

const meta = {
  title: 'UI/SectionHeader',
  component: SectionHeader,
  args: {
    title: 'Para onde foi o dinheiro',
    subtitle: 'R$ 8.913,47 em 8 categorias',
    as: 'h2',
  },
  argTypes: { as: { control: 'inline-radio', options: ['h2', 'h3'] } },
} satisfies Meta<typeof SectionHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Padrao: Story = { name: 'Padrão' };

export const ComAcoes: Story = {
  name: 'Com ações',
  args: {
    actions: (
      <>
        <button
          type="button"
          className="focus-ring rounded-sm text-body-sm text-text-subtle hover:underline"
        >
          ver tabela
        </button>
        <IconButton label="Arrastar bloco" icon={<GripVertical />} />
      </>
    ),
  },
};

export const BlocoEscuro: Story = {
  name: 'Bloco (escuro, painel por tom)',
  globals: { theme: 'dark' },
  render: () => (
    <SectionBlock title="Maiores gastos" subtitle="Novembro">
      <p className="text-body text-text-subtle">Conteúdo do bloco.</p>
    </SectionBlock>
  ),
};
