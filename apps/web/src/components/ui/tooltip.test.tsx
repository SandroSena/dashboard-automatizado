import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { IconButton } from './icon-button';
import { TooltipProvider } from './tooltip';

describe('Tooltip', () => {
  it('o primeiro abre após o atraso; o seguinte, no mesmo Provider, abre na hora (sem animação)', async () => {
    const user = userEvent.setup();
    render(
      <TooltipProvider>
        <IconButton label="Buscar" icon={<span />} />
        <IconButton label="Lançar" icon={<span />} />
      </TooltipProvider>,
    );

    // Coordenadas explícitas: no jsdom tudo mede 0×0 e a "área de passagem" do Radix (do
    // gatilho até o balão) engoliria o ponteiro parado em (0, 0).
    await user.pointer({
      target: screen.getByRole('button', { name: 'Buscar' }),
      coords: { clientX: 10, clientY: 10 },
    });
    expect(await screen.findByRole('tooltip', { name: 'Buscar' })).toHaveAttribute(
      'data-state',
      'delayed-open',
    );

    // Vários movimentos, como num navegador: o Radix só fecha o primeiro quando o ponteiro sai
    // da área de passagem (que inclui uma borda em volta do ponto onde ele deixou o gatilho).
    const next = screen.getByRole('button', { name: 'Lançar' });
    await user.pointer([
      { target: next, coords: { clientX: 300, clientY: 300 } },
      { target: next, coords: { clientX: 320, clientY: 300 } },
      { target: next, coords: { clientX: 340, clientY: 300 } },
    ]);
    expect(await screen.findByRole('tooltip', { name: 'Lançar' })).toHaveAttribute(
      'data-state',
      'instant-open',
    );
    // O balão visível é marcado: o globals.css tira a animação de saída do anterior enquanto
    // houver um `instant-open` (ADR 0026, revisão da Fase 1).
    expect(
      document.querySelector('[data-slot="tooltip"][data-state="instant-open"]'),
    ).not.toBeNull();
  });

  it('funciona sem Provider acima (traz o próprio)', async () => {
    const user = userEvent.setup();
    render(<IconButton label="Fechar" icon={<span />} />);
    await user.hover(screen.getByRole('button', { name: 'Fechar' }));
    expect(await screen.findByRole('tooltip', { name: 'Fechar' })).toBeInTheDocument();
  });
});
