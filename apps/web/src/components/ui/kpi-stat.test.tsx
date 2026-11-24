import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { textIs } from '@/test/text';
import { KpiStat } from './kpi-stat';

describe('KpiStat', () => {
  it('mostra rótulo, valor e variação com comparação', () => {
    render(
      <KpiStat
        label="Saldo do mês"
        value={{ kind: 'money', cents: 356_653 }}
        delta={{ value: -0.194, unit: 'percent', comparison: 'vs out/26' }}
      />,
    );
    const term = screen.getByRole('term');
    expect(term).toHaveTextContent('Saldo do mês');
    expect(screen.getByText(textIs('R$ 3.566,53'))).toBeInTheDocument();
    expect(screen.getByText('−19,4%', { exact: false })).toBeInTheDocument();
    expect(screen.getByText('vs out/26')).toBeInTheDocument();
  });

  it('pinta a variação conforme goodWhen (gasto subindo é ruim)', () => {
    render(
      <KpiStat
        label="Gasto"
        value={{ kind: 'money', cents: 891_347 }}
        delta={{ value: 0.042, unit: 'percent', comparison: 'vs out/26' }}
        goodWhen="down"
      />,
    );
    const delta = screen.getByText('+4,2%', { exact: false });
    expect(delta).toHaveAttribute('data-tone', 'negative');
    expect(delta).toHaveClass('text-negative');
    // nunca só cor: o leitor de tela ouve o sentido
    expect(screen.getByText('(desfavorável)')).toHaveClass('sr-only');
  });

  it('receita subindo é boa', () => {
    render(
      <KpiStat
        label="Recebido"
        value={{ kind: 'money', cents: 1_248_000 }}
        delta={{ value: 0.05, unit: 'percent', comparison: 'vs out/26' }}
      />,
    );
    expect(screen.getByText('+5,0%', { exact: false })).toHaveAttribute('data-tone', 'positive');
    expect(screen.getByText('(favorável)')).toBeInTheDocument();
  });

  it('variação nula fica neutra', () => {
    render(
      <KpiStat
        label="Recebido"
        value={{ kind: 'money', cents: 1 }}
        delta={{ value: 0.0001, unit: 'percent', comparison: 'vs out/26' }}
      />,
    );
    expect(screen.getByText('0,0%', { exact: false })).toHaveAttribute('data-tone', 'neutral');
  });

  it('formata percentual e pontos percentuais', () => {
    render(
      <KpiStat
        label="Taxa de poupança"
        value={{ kind: 'percent', ratio: 0.286 }}
        delta={{ value: -5.5, unit: 'points', comparison: 'vs out/26' }}
      />,
    );
    const dl = screen.getByRole('term').closest('dl');
    if (!dl) throw new Error('dl ausente');
    expect(within(dl).getByText('28,6%')).toBeInTheDocument();
    expect(within(dl).getByText('−5,5 p.p.', { exact: false })).toBeInTheDocument();
  });

  it('mostra "—" quando a razão não existe (sem receitas)', () => {
    render(<KpiStat label="Taxa de poupança" value={{ kind: 'percent', ratio: null }} />);
    expect(screen.getByText('—')).toBeInTheDocument();
  });

  it('mostra skeleton acessível enquanto carrega', () => {
    render(<KpiStat label="Saldo do mês" loading />);
    expect(screen.getByRole('status')).toHaveTextContent('Carregando Saldo do mês');
    expect(screen.queryByRole('term')).not.toBeInTheDocument();
  });
});
