import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { SegmentedFilter } from './segmented-filter';

const OPTIONS = [
  { value: 'todos', label: 'Todos' },
  { value: 'despesas', label: 'Despesas' },
  { value: 'receitas', label: 'Receitas' },
] as const;

type Value = (typeof OPTIONS)[number]['value'];

function Harness({ onChange }: { onChange?: (v: Value) => void }) {
  const [value, setValue] = useState<Value>('todos');
  return (
    <SegmentedFilter
      label="Mostrar"
      options={OPTIONS}
      value={value}
      onValueChange={(v) => {
        setValue(v);
        onChange?.(v);
      }}
    />
  );
}

describe('SegmentedFilter', () => {
  it('é um grupo de botões de alternância: um só pressionado, com nome do grupo', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const group = screen.getByRole('group', { name: 'Mostrar' });
    const buttons = within(group).getAllByRole('button');
    expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
    await userEvent.click(within(group).getByRole('button', { name: 'Receitas' }));
    expect(onChange).toHaveBeenCalledWith('receitas');
    expect(within(group).getByRole('button', { name: 'Receitas' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // Clicar no que já está ativo não dispara de novo.
    await userEvent.click(within(group).getByRole('button', { name: 'Receitas' }));
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('a pílula nasce no lugar sem animar e só liga a transição depois da 1ª medida', async () => {
    const { container } = render(<Harness />);
    const pill = container.querySelector<HTMLElement>('[data-slide-indicator]');
    expect(pill).not.toBeNull();
    expect(pill).toHaveAttribute('aria-hidden', 'true');
    // Medida feita (visível), mas sem `data-ready` no 1º quadro: nada desliza ao carregar.
    expect(pill?.style.opacity).toBe('1');
    expect(pill).not.toHaveAttribute('data-ready');
    await act(async () => {
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    });
    expect(pill).toHaveAttribute('data-ready');
  });
});
