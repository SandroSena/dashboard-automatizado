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

describe('ScopeTabs com Casal indisponível', () => {
  it('Casal fica focável, com aria-disabled e a dica, e não troca o escopo', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(
      <ScopeTabs
        value="personal"
        onValueChange={onChange}
        coupleDisabledReason="Disponível quando você fizer parte de um casal."
      />,
    );
    const couple = screen.getByRole('tab', { name: 'Casal' });
    expect(couple).toHaveAttribute('aria-disabled', 'true');
    expect(couple).toHaveAccessibleDescription('Disponível quando você fizer parte de um casal.');
    await user.click(couple);
    await user.click(screen.getByRole('tab', { name: 'Pessoal' }));
    await user.keyboard('{ArrowRight}');
    expect(couple).toHaveFocus();
    expect(onChange).not.toHaveBeenCalledWith('couple');
  });
});
