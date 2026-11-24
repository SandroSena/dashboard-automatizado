import type { Meta, StoryObj } from '@storybook/react-vite';
import { useLayoutEffect, type ReactNode } from 'react';
import { useLaunchStore } from '@/stores/launch-store';
import { FakeApi, startFakeApi } from './fake-api-worker';
import { meSandroCasal, meSandroSolo } from './session-fixtures';
import { LoggedInApp } from './story-router';

interface ScreenProps {
  path: string;
  couple?: boolean;
  empty?: boolean;
  delayMs?: number;
  launchOpen?: boolean;
}

function OpenLaunch({ open, children }: { open: boolean; children: ReactNode }) {
  useLayoutEffect(() => {
    useLaunchStore.setState({ open, everOpened: open, preset: {} });
    return () => {
      useLaunchStore.setState({ open: false, everOpened: false, preset: {} });
    };
  }, [open]);
  return children;
}

/** Tela real (roteador + queries) contra a API falsa em memória. */
function Screen({
  path,
  couple = true,
  empty = false,
  delayMs = 0,
  launchOpen = false,
}: ScreenProps) {
  const user = couple ? meSandroCasal : meSandroSolo;
  return (
    <FakeApi user={user} empty={empty} delayMs={delayMs}>
      <OpenLaunch open={launchOpen}>
        <LoggedInApp me={user} path={path} />
      </OpenLaunch>
    </FakeApi>
  );
}

const meta = {
  title: 'Telas/Fase 3',
  component: Screen,
  parameters: { layout: 'fullscreen' },
  loaders: [async () => ({ worker: await startFakeApi() })],
  globals: { viewport: { value: 'desktop1440', isRotated: false } },
} satisfies Meta<typeof Screen>;

export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' } as const;
const mobile = { viewport: { value: 'mobile360', isRotated: false } } as const;

export const VisaoGeral: Story = { name: 'Visão geral', args: { path: '/' } };
export const VisaoGeralEscuro: Story = {
  name: 'Visão geral (escuro)',
  args: { path: '/' },
  globals: dark,
};
export const VisaoGeralMobile: Story = {
  name: 'Visão geral (mobile 360)',
  args: { path: '/' },
  globals: mobile,
};
export const VisaoGeralConsolidado: Story = {
  name: 'Visão geral com a parte do casal',
  args: { path: '/?consolidado=true' },
};
export const VisaoGeralVazia: Story = {
  name: 'Visão geral sem lançamentos',
  args: { path: '/', empty: true, couple: false },
};
export const VisaoGeralCarregando: Story = {
  name: 'Visão geral carregando',
  args: { path: '/', delayMs: 600_000 },
};

export const EspacoDoCasal: Story = {
  name: 'Espaço do casal',
  args: { path: '/?escopo=casal' },
};
export const EspacoDoCasalEscuro: Story = {
  name: 'Espaço do casal (escuro)',
  args: { path: '/?escopo=casal' },
  globals: dark,
};
export const EspacoDoCasalMobile: Story = {
  name: 'Espaço do casal (mobile 360)',
  args: { path: '/?escopo=casal' },
  globals: mobile,
};
export const CriarCasal: Story = { name: 'Criar o casal', args: { path: '/casal', couple: false } };

export const Lancar: Story = { name: 'Lançar (diálogo)', args: { path: '/', launchOpen: true } };
export const LancarMobile: Story = {
  name: 'Lançar (folha, mobile 360)',
  args: { path: '/', launchOpen: true },
  globals: mobile,
};
export const LancarEscuro: Story = {
  name: 'Lançar (escuro)',
  args: { path: '/', launchOpen: true },
  globals: dark,
};

export const Lancamentos: Story = { name: 'Lançamentos', args: { path: '/lancamentos' } };
export const LancamentosEscuro: Story = {
  name: 'Lançamentos (escuro)',
  args: { path: '/lancamentos' },
  globals: dark,
};
export const LancamentosMobile: Story = {
  name: 'Lançamentos (mobile 360)',
  args: { path: '/lancamentos' },
  globals: mobile,
};
export const LancamentosVazio: Story = {
  name: 'Lançamentos sem resultados',
  args: { path: '/lancamentos?q=nada-por-aqui' },
};

export const Orcamentos: Story = { name: 'Orçamentos', args: { path: '/orcamentos' } };
export const OrcamentosEscuro: Story = {
  name: 'Orçamentos (escuro)',
  args: { path: '/orcamentos' },
  globals: dark,
};
export const OrcamentosMobile: Story = {
  name: 'Orçamentos (mobile 360)',
  args: { path: '/orcamentos' },
  globals: mobile,
};

export const Categorias: Story = { args: { path: '/categorias' } };
export const CategoriasEscuro: Story = {
  name: 'Categorias (escuro)',
  args: { path: '/categorias?arquivadas=true' },
  globals: dark,
};
export const CategoriasMobile: Story = {
  name: 'Categorias (mobile 360)',
  args: { path: '/categorias' },
  globals: mobile,
};

export const TokensDoClaude: Story = {
  name: 'Tokens do Claude',
  args: { path: '/preferencias/claude' },
};
export const TokensDoClaudeEscuro: Story = {
  name: 'Tokens do Claude (escuro)',
  args: { path: '/preferencias/claude' },
  globals: dark,
};
export const TokensDoClaudeMobile: Story = {
  name: 'Tokens do Claude (mobile 360)',
  args: { path: '/preferencias/claude' },
  globals: mobile,
};

export const PreferenciasExcluirConta: Story = {
  name: 'Preferências (sem casal: excluir conta)',
  args: { path: '/preferencias', couple: false },
};

export const Autorizar: Story = {
  name: 'Autorizar o Claude (consentimento)',
  args: { path: '/autorizar?pedido=pedido-claude-0123456789' },
};
export const AutorizarEscuro: Story = {
  name: 'Autorizar o Claude (escuro)',
  args: { path: '/autorizar?pedido=pedido-claude-0123456789' },
  globals: dark,
};
export const AutorizarMobile: Story = {
  name: 'Autorizar o Claude (mobile 360)',
  args: { path: '/autorizar?pedido=pedido-claude-0123456789' },
  globals: mobile,
};
export const AutorizarProgramaLocal: Story = {
  name: 'Autorizar: programa local (Claude Code)',
  args: { path: '/autorizar?pedido=pedido-local-0123456789', couple: false },
};
export const AutorizarExpirado: Story = {
  name: 'Autorizar: pedido expirado',
  args: { path: '/autorizar?pedido=pedido-que-nao-existe-123', couple: false },
};
