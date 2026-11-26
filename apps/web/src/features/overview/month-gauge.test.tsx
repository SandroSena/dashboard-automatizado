import type { MonthPaceDto } from '@repo/shared';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { plain } from '@/test/text';
import { MonthGauge } from './components/month-gauge';

const pace = (o: Partial<MonthPaceDto> = {}): MonthPaceDto => ({
  spentShare: 0.714,
  monthShare: 25 / 30,
  elapsedDays: 25,
  daysInMonth: 30,
  status: 'ok',
  ...o,
});

describe('MonthGauge (medidor do mês, Fase 2 premium)', () => {
  it('mês corrente: %, barra, "hoje · dia N", escala de dias, status e atualização', () => {
    render(
      <MonthGauge
        month="2026-11"
        monthStatus="current"
        pace={pace()}
        updatedAt="atualizado hoje, 17:55"
      />,
    );
    const gauge = screen.getByTestId('month-ruler');
    const text = plain(gauge.textContent);
    expect(within(gauge).getByRole('heading', { name: 'O mês até aqui' })).toBeInTheDocument();
    expect(text).toContain('71,4%do que entrou já saiu');
    expect(within(gauge).getByTestId('gauge-today')).toHaveTextContent('hoje · dia 25');
    // A marca de hoje fica onde a API diz que o mês está (25/30).
    expect(within(gauge).getByTestId('gauge-today').style.left).toMatch(/^83\.3/);
    // Escala: 1, 5, 10, 15, 20, 25 e o último dia.
    for (const d of ['1', '5', '10', '15', '20', '25', '30']) {
      expect(within(gauge).getByText(d)).toBeInTheDocument();
    }
    expect(text).toContain('No ritmo. O mês está em 83,3% e o gasto, em 71,4% do que entrou.');
    expect(text).toContain('atualizado hoje, 17:55');
    // A barra cresce na entrada (scaleX), não o texto.
    expect(gauge.querySelector('[data-enter="fill"]')).toHaveStyle({ width: '71.4%' });
  });

  it('na frente do calendário: aviso em warning, nada vermelho', () => {
    render(
      <MonthGauge
        month="2026-11"
        monthStatus="current"
        pace={pace({ status: 'ahead', spentShare: 0.95 })}
      />,
    );
    const gauge = screen.getByTestId('month-ruler');
    expect(plain(gauge.textContent)).toContain('O gasto está na frente do calendário.');
    expect(gauge.querySelector('[data-pace="ahead"] svg')).toHaveClass('text-warning');
    expect(gauge.querySelector('.text-negative')).toBeNull();
  });

  it('mês fechado: sem a marca de hoje, "Mês fechado" e a data em que fechou', () => {
    render(
      <MonthGauge
        month="2026-10"
        monthStatus="past"
        pace={pace({
          monthShare: 1,
          elapsedDays: 31,
          daysInMonth: 31,
          status: 'none',
          spentShare: 0.558,
        })}
      />,
    );
    const gauge = screen.getByTestId('month-ruler');
    expect(within(gauge).getByRole('heading', { name: 'outubro inteiro' })).toBeInTheDocument();
    expect(within(gauge).queryByTestId('gauge-today')).toBeNull();
    expect(plain(gauge.textContent)).toContain('Mês fechado. Saíram 55,8% do que entrou.');
    expect(plain(gauge.textContent)).toContain('mês fechado em 31 de outubro');
  });

  it('sem receita no mês corrente: trilha hachurada e explica', () => {
    render(
      <MonthGauge
        month="2026-11"
        monthStatus="current"
        pace={pace({ spentShare: null, status: 'none' })}
      />,
    );
    const gauge = screen.getByTestId('month-ruler');
    expect(plain(gauge.textContent)).toContain('sem receita lançada');
    expect(gauge.querySelector('.hatch-subtle')).not.toBeNull();
    expect(gauge.querySelector('[data-enter="fill"]')).toBeNull();
  });

  it('mês futuro: não aparece', () => {
    const { container } = render(
      <MonthGauge
        month="2027-03"
        monthStatus="future"
        pace={pace({ monthShare: 0, elapsedDays: 0 })}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
