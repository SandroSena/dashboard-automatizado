import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ScopeTabs, type Scope } from './scope-tabs';

function Harness({ onChange, controls }: { onChange?: (s: Scope) => void; controls?: string }) {
  const [scope, setScope] = useState<Scope>('personal');
  return (
    <ScopeTabs
      value={scope}
      controls={controls}
      onValueChange={(s) => {
        setScope(s);
        onChange?.(s);
      }}
    />
  );
}

describe('ScopeTabs', () => {
  it('renderiza abas Pessoal e Casal com a ativa selecionada', () => {
    render(<Harness />);
    expect(screen.getByRole('tablist', { name: 'Escopo' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Pessoal' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Casal' })).toHaveAttribute('aria-selected', 'false');
  });

  it('troca de escopo com clique', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await userEvent.click(screen.getByRole('tab', { name: 'Casal' }));
    expect(onChange).toHaveBeenCalledWith('couple');
    expect(screen.getByRole('tab', { name: 'Casal' })).toHaveAttribute('aria-selected', 'true');
  });

  it('setas trocam o escopo (ativação automática)', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await userEvent.tab();
    expect(screen.getByRole('tab', { name: 'Pessoal' })).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Casal' })).toHaveFocus();
    expect(onChange).toHaveBeenLastCalledWith('couple');
    await userEvent.keyboard('{ArrowLeft}');
    expect(onChange).toHaveBeenLastCalledWith('personal');
  });

  it('aponta aria-controls para a região informada (e não para painéis inexistentes)', () => {
    const { unmount } = render(<Harness />);
    expect(screen.getByRole('tab', { name: 'Pessoal' })).not.toHaveAttribute('aria-controls');
    unmount();
    render(<Harness controls="conteudo" />);
    expect(screen.getByRole('tab', { name: 'Casal' })).toHaveAttribute('aria-controls', 'conteudo');
  });
});
