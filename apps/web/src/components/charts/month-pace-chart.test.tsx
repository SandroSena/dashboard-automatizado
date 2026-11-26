import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { plain } from '@/test/text';
import { MonthPaceChart, placeMarginLabels } from './month-pace-chart';

const points = Array.from({ length: 25 }, (_, i) => ({
  day: i + 1,
  cumulativeCents: (i + 1) * 35_000,
  dayCents: 35_000,
}));

describe('placeMarginLabels (rótulos da margem sem colisão)', () => {
  it('empurra o de baixo quando ficariam a menos de 32px', () => {
    const placed = placeMarginLabels(
      [
        { key: 'a', y: 100 },
        { key: 'b', y: 110 },
      ],
      0,
      300,
    );
    expect(placed.map((l) => l.y)).toEqual([100, 132]);
  });

  it('perto do fundo, sobe o grupo em vez de sair do gráfico', () => {
    const placed = placeMarginLabels(
      [
        { key: 'a', y: 290 },
        { key: 'b', y: 295 },
      ],
      0,
      300,
    );
    expect(placed.map((l) => l.y)).toEqual([268, 300]);
  });
});

describe('MonthPaceChart (Ritmo do mês)', () => {
  it('rótulos "Entrou" e "Estimativa" na margem direita, marca "hoje" e estimativa tracejada', () => {
    render(
      <MonthPaceChart
        points={points}
        daysInMonth={30}
        todayDay={25}
        projectionCents={1_069_616}
        incomeCents={1_248_000}
        seriesLabel="Gasto"
        monthShort="nov"
      />,
    );
    const chart = screen.getByTestId('month-pace-chart');
    const income = chart.querySelector('[data-label="income"]');
    const estimate = chart.querySelector('[data-label="estimate"]');
    expect(plain(income?.textContent ?? '')).toBe('EntrouR$ 12,5 mil');
    expect(plain(estimate?.textContent ?? '')).toBe('EstimativaR$ 10,7 mil');
    // Os dois rótulos ficam a pelo menos duas linhas de distância.
    const y = (el: Element | null) => Number(el?.querySelector('text')?.getAttribute('y'));
    expect(Math.abs(y(income) - y(estimate))).toBeGreaterThanOrEqual(32);
    expect(within(chart).getByTestId('pace-today')).toHaveTextContent('hoje');
    expect(within(chart).getByTestId('pace-estimate').querySelector('line')).toHaveAttribute(
      'stroke-dasharray',
      '4 4',
    );
  });

  it('mês fechado: o rótulo da margem é o gasto, sem estimativa nem "hoje"', () => {
    render(
      <MonthPaceChart
        points={points}
        daysInMonth={25}
        todayDay={null}
        projectionCents={null}
        incomeCents={1_248_000}
        seriesLabel="Gasto"
        monthShort="out"
      />,
    );
    const chart = screen.getByTestId('month-pace-chart');
    expect(plain(chart.querySelector('[data-label="spent"]')?.textContent ?? '')).toBe(
      'GastoR$ 8,8 mil',
    );
    expect(within(chart).queryByTestId('pace-estimate')).toBeNull();
    expect(within(chart).queryByTestId('pace-today')).toBeNull();
  });

  it('tooltip segue o ponteiro na hora: dia, somado e o gasto do dia', () => {
    render(
      <MonthPaceChart
        points={points}
        daysInMonth={30}
        todayDay={25}
        projectionCents={null}
        incomeCents={null}
        previous={{
          label: 'Outubro',
          points: points.map((p) => ({ ...p, cumulativeCents: p.cumulativeCents / 2 })),
        }}
        seriesLabel="Gasto"
        monthShort="nov"
      />,
    );
    const chart = screen.getByTestId('month-pace-chart');
    const hit = chart.querySelector('rect[fill="transparent"]');
    if (!hit) throw new Error('área de hover ausente');
    // jsdom: o gráfico mede 640px (largura padrão) a partir de x = 0; o ponteiro no dia 15.
    fireEvent.pointerMove(hit, { clientX: 58 + (14 / 29) * (640 - 58 - 104) });
    const tip = plain(chart.textContent);
    expect(tip).toContain('15 nov');
    expect(tip).toContain('Somado até o diaR$ 5.250,00');
    expect(tip).toContain('Nesse diaR$ 350,00');
    expect(tip).toContain('OutubroR$ 2.625,00');
    fireEvent.pointerLeave(hit);
    expect(plain(chart.textContent)).not.toContain('Somado até o dia');
  });
});
