import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn, userEvent } from 'storybook/test';
import { emptySearch, searchResults } from '@/stories/fixtures';
import { SearchField } from './search-field';

const meta = {
  title: 'Layout/SearchField',
  component: SearchField,
  args: {
    onQueryChange: fn(),
    onSelect: fn(),
    onSeeAll: fn(),
    onRetry: fn(),
    status: 'idle',
  },
  decorators: [
    (Story) => (
      <div className="flex min-h-120 justify-start">
        <div className="w-80">
          <Story />
        </div>
      </div>
    ),
  ],
} satisfies Meta<typeof SearchField>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Foca o campo pelo atalho "/" (como o usuário faria). */
const focusByShortcut = async () => {
  await userEvent.keyboard('/');
};

export const Fechada: Story = {};

export const Foco: Story = {
  name: 'Foco (atalho / ou Ctrl+K)',
  play: focusByShortcut,
};

export const Resultados: Story = {
  args: {
    defaultQuery: 'ifood',
    status: 'success',
    results: searchResults,
    focusOnMount: true,
    defaultActiveIndex: 0,
  },
};

export const SemResultados: Story = {
  name: 'Sem resultados',
  args: { defaultQuery: 'padaria x', status: 'success', results: emptySearch, focusOnMount: true },
};

export const Carregando: Story = {
  args: { defaultQuery: 'ifood', status: 'loading', focusOnMount: true },
};

export const Erro: Story = {
  args: { defaultQuery: 'ifood', status: 'error', focusOnMount: true },
};

export const ResultadosEscuro: Story = {
  name: 'Resultados (escuro)',
  args: {
    defaultQuery: 'ifood',
    status: 'success',
    results: searchResults,
    focusOnMount: true,
    defaultActiveIndex: 0,
  },
  globals: { theme: 'dark' },
};

export const MobileExpandida: Story = {
  name: 'Mobile (expandida)',
  args: {
    layout: 'expanded',
    defaultQuery: 'ifood',
    status: 'success',
    results: searchResults,
    focusOnMount: true,
    enableShortcut: false,
    onBack: fn(),
  },
  globals: { viewport: { value: 'mobile360', isRotated: false } },
  decorators: [
    (Story) => (
      <div className="-m-4 min-h-dvh bg-surface-overlay p-2">
        <Story />
      </div>
    ),
  ],
};
