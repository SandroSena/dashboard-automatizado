import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MorphButton } from './morph-button';

const labels = { idle: 'Entrar', loading: 'Entrando', done: 'Pronto' };

describe('MorphButton', () => {
  it('lê só o estado atual; os outros rótulos ficam escondidos do leitor de tela', () => {
    const { rerender } = render(<MorphButton state="idle" labels={labels} />);
    const button = screen.getByRole('button', { name: 'Entrar' });
    expect(button).toBeEnabled();
    expect(button).not.toHaveAttribute('aria-busy');

    rerender(<MorphButton state="loading" labels={labels} />);
    expect(screen.getByRole('button', { name: 'Entrando' })).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('button', { name: 'Entrando' })).toBeDisabled();

    rerender(<MorphButton state="done" labels={labels} />);
    expect(screen.getByRole('button', { name: 'Pronto' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Pronto' })).not.toHaveAttribute('aria-busy');
  });

  it('os três rótulos dividem a mesma célula (a largura não pula) e o ocupado segue com cor cheia', () => {
    render(<MorphButton state="loading" labels={labels} />);
    const button = screen.getByRole('button');
    const layers = button.querySelectorAll('[data-morph-layer]');
    expect(layers).toHaveLength(3);
    for (const l of layers) expect(l).toHaveClass('col-start-1', 'row-start-1');
    expect([...layers].map((l) => l.getAttribute('aria-hidden'))).toEqual(['true', null, 'true']);
    expect(button).toHaveAttribute('data-morph', 'loading');
    expect(button).toHaveClass('disabled:opacity-100');
  });
});
