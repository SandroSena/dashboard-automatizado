import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { MonthSelect, MonthStepper } from './month-select';

async function open(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('combobox', { name: 'Mês' }));
  return screen.findByRole('listbox');
}

describe('MonthSelect (Fase 6, opção A)', () => {
  it('sem meses futuros: lista como antes, sem grupos', async () => {
    const user = userEvent.setup();
    render(
      <MonthSelect
        value="2026-11"
        currentMonth="2026-11"
        maxMonth="2026-11"
        onValueChange={vi.fn()}
      />,
    );
    const list = await open(user);
    expect(within(list).queryAllByRole('group')).toHaveLength(0);
    const options = within(list).getAllByRole('option');
    expect(options).toHaveLength(13);
    expect(options[0]).toHaveTextContent('novembro de 2026');
  });

  it('com meses futuros: "Próximos meses", "Este mês" e "Meses anteriores", do mais novo ao mais antigo', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <MonthSelect
        value="2026-11"
        currentMonth="2026-11"
        maxMonth="2027-03"
        onValueChange={onChange}
      />,
    );
    const list = await open(user);
    const groups = within(list).getAllByRole('group');
    expect(groups).toHaveLength(3);
    const [future, current, past] = groups;
    if (!future || !current || !past) throw new Error('grupos');
    expect(future).toHaveAccessibleName(/Próximos meses/);
    expect(current).toHaveAccessibleName('Este mês');
    expect(past).toHaveAccessibleName('Meses anteriores');
    expect(
      within(future)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['março de 2027', 'fevereiro de 2027', 'janeiro de 2027', 'dezembro de 2026']);
    expect(within(current).getAllByRole('option')).toHaveLength(1);
    expect(within(past).getAllByRole('option')).toHaveLength(12);
    await user.click(within(future).getByRole('option', { name: 'março de 2027' }));
    expect(onChange).toHaveBeenCalledWith('2027-03');
  });

  it('"Todo o período" fica no topo, fora dos grupos; mês da URL fora da faixa aparece no grupo certo', async () => {
    const user = userEvent.setup();
    render(
      <MonthSelect
        value="2028-01"
        currentMonth="2026-11"
        maxMonth="2027-01"
        allowAll
        onValueChange={vi.fn()}
      />,
    );
    const list = await open(user);
    expect(within(list).getAllByRole('option')[0]).toHaveTextContent('Todo o período');
    const [future] = within(list).getAllByRole('group');
    if (!future) throw new Error('grupo');
    expect(within(future).getAllByRole('option')[0]).toHaveTextContent('janeiro de 2028');
  });

  it('enquanto a faixa da API não chega (maxMonth ausente), oferece só o corrente e os anteriores', async () => {
    const user = userEvent.setup();
    render(<MonthSelect value="2026-11" currentMonth="2026-11" onValueChange={vi.fn()} />);
    const list = await open(user);
    expect(within(list).queryAllByRole('group')).toHaveLength(0);
    expect(within(list).getAllByRole('option')).toHaveLength(13);
  });
});

describe('MonthStepper (Fase 7): setas ‹ › com o mês de destino no nome', () => {
  it('a da frente para no último mês oferecido; a de trás, no 1º mês com lançamento', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { rerender } = render(
      <MonthStepper
        value="2026-11"
        currentMonth="2026-11"
        maxMonth="2026-11"
        minMonth="2026-10"
        onValueChange={onChange}
      />,
    );
    expect(screen.getByRole('button', { name: 'Próximo mês: dezembro de 2026' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Mês anterior: outubro de 2026' }));
    expect(onChange).toHaveBeenCalledWith('2026-10');

    rerender(
      <MonthStepper
        value="2026-10"
        currentMonth="2026-11"
        maxMonth="2027-02"
        minMonth="2026-10"
        onValueChange={onChange}
      />,
    );
    expect(screen.getByRole('button', { name: 'Mês anterior: setembro de 2026' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Próximo mês: novembro de 2026' }));
    expect(onChange).toHaveBeenLastCalledWith('2026-11');
  });

  it('com meses futuros, a seta da frente passa do mês corrente até o último lançado', () => {
    render(
      <MonthStepper
        value="2027-02"
        currentMonth="2026-11"
        maxMonth="2027-02"
        minMonth={null}
        onValueChange={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: 'Próximo mês: março de 2027' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Mês anterior: janeiro de 2027' })).toBeEnabled();
  });
});
