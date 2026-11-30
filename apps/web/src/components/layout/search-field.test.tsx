import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  SearchField,
  type SearchFieldProps,
  type SearchResults,
  type SearchStatus,
} from './search-field';

const results: SearchResults = {
  personal: [
    {
      id: 'a',
      date: '2026-11-23',
      description: 'iFood',
      categoryName: 'Restaurantes',
      categoryColor: 3,
      amountCents: -4_590,
      scope: 'personal',
    },
    {
      id: 'b',
      date: '2026-11-02',
      description: 'iFood Mercado',
      categoryName: 'Mercado',
      categoryColor: 2,
      amountCents: -3_800,
      scope: 'personal',
    },
  ],
  couple: [
    {
      id: 'c',
      date: '2026-11-09',
      description: 'iFood — jantar',
      categoryName: 'Restaurantes',
      categoryColor: 3,
      amountCents: -8_840,
      scope: 'couple',
      paidBy: { label: 'Laura pagou', member: 2 },
    },
  ],
  total: 7,
};

type HarnessProps = Partial<SearchFieldProps> & { found?: SearchResults };

/** Simula a busca no servidor: qualquer termo devolve `found`. */
function Harness({ found = results, onQueryChange, ...props }: HarnessProps) {
  const [state, setState] = useState<{ status: SearchStatus; results?: SearchResults }>({
    status: 'idle',
  });
  return (
    <>
      <label>
        Observação
        <input type="text" />
      </label>
      <SearchField
        onSelect={vi.fn()}
        onSeeAll={vi.fn()}
        {...props}
        status={state.status}
        results={state.results}
        onQueryChange={(q) => {
          onQueryChange?.(q);
          setState(q ? { status: 'success', results: found } : { status: 'idle' });
        }}
      />
    </>
  );
}

const searchBox = () => screen.getByRole('combobox', { name: 'Buscar lançamentos' });

describe('SearchField — atalhos', () => {
  it('"/" foca a busca', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    expect(searchBox()).not.toHaveFocus();
    await user.keyboard('/');
    expect(searchBox()).toHaveFocus();
    expect(searchBox()).toHaveValue('');
  });

  it('Ctrl+K foca a busca', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.keyboard('{Control>}k{/Control}');
    expect(searchBox()).toHaveFocus();
  });

  it('não dispara quando o foco está em outro campo', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const other = screen.getByRole('textbox', { name: 'Observação' });
    await user.click(other);
    await user.keyboard('/');
    await user.keyboard('{Control>}k{/Control}');
    expect(other).toHaveFocus();
    expect(other).toHaveValue('/');
    expect(searchBox()).not.toHaveFocus();
  });

  it('pode ser desligado', async () => {
    const user = userEvent.setup();
    render(<Harness enableShortcut={false} />);
    await user.keyboard('/');
    expect(searchBox()).not.toHaveFocus();
  });
});

describe('SearchField — busca', () => {
  it('troca o placeholder ao focar', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    expect(searchBox()).toHaveAttribute('placeholder', 'Buscar lançamentos');
    await user.click(searchBox());
    expect(searchBox()).toHaveAttribute('placeholder', 'Descrição, categoria ou valor');
  });

  it('aplica debounce de 200ms no termo', () => {
    // Relógio falso: com o real, uma máquina lenta passava dos 200ms entre montar e digitar.
    // Digita com fireEvent (síncrono): o userEvent espera um setTimeout(0) do Testing Library
    // que só o relógio falso do Jest sabe avançar, e travaria aqui.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const onQueryChange = vi.fn();
      render(<Harness onQueryChange={onQueryChange} />);
      fireEvent.focus(searchBox());
      for (const term of ['i', 'if', 'ifo', 'ifoo', 'ifood']) {
        fireEvent.change(searchBox(), { target: { value: term } });
      }
      act(() => {
        vi.advanceTimersByTime(199);
      });
      expect(onQueryChange).not.toHaveBeenCalled();
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(onQueryChange).toHaveBeenCalledTimes(1);
      expect(onQueryChange).toHaveBeenCalledWith('ifood');
    } finally {
      vi.useRealTimers();
    }
  });

  it('mostra resultados agrupados e navega com setas + Enter', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} />);
    await user.click(searchBox());
    await user.keyboard('ifood');
    const listbox = await screen.findByRole('listbox', { name: 'Resultados da busca' });
    expect(listbox).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Pessoal · 2' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Casal · 1' })).toBeInTheDocument();
    expect(screen.getAllByRole('option')).toHaveLength(3);
    expect(screen.getByText('Laura pagou')).toBeInTheDocument();
    expect(searchBox()).toHaveAttribute('aria-expanded', 'true');

    await user.keyboard('{ArrowDown}{ArrowDown}');
    const active = screen.getAllByRole('option')[1];
    expect(active).toHaveAttribute('aria-selected', 'true');
    expect(searchBox()).toHaveAttribute('aria-activedescendant', active?.id);

    await user.keyboard('{Enter}');
    expect(onSelect).toHaveBeenCalledWith(results.personal[1]);
  });

  it('Esc fecha os resultados e, de novo, limpa o campo', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(searchBox());
    await user.keyboard('ifood');
    await screen.findByRole('listbox');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(searchBox()).toHaveValue('ifood');
    await user.keyboard('{Escape}');
    expect(searchBox()).toHaveValue('');
  });

  it('"Ver todos" leva ao termo buscado', async () => {
    const user = userEvent.setup();
    const onSeeAll = vi.fn();
    render(<Harness onSeeAll={onSeeAll} />);
    await user.click(searchBox());
    await user.keyboard('ifood');
    await user.click(await screen.findByRole('button', { name: 'Ver todos os 7 resultados' }));
    expect(onSeeAll).toHaveBeenCalledWith('ifood');
  });

  it('sem resultados: orienta e nunca oferece criar um lançamento', async () => {
    const user = userEvent.setup();
    render(<Harness found={{ personal: [], couple: [], total: 0 }} />);
    await user.click(searchBox());
    await user.keyboard('gastei 45 no ifood');
    expect(
      await screen.findByText('Nada encontrado para “gastei 45 no ifood”', { exact: false }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /lançar|criar|adicionar/i }),
    ).not.toBeInTheDocument();
  });
});
