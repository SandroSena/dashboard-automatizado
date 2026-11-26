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
    // Faixa de KPIs (Fase 2 premium): o "%" vem menor, num span à parte — o texto é o mesmo.
    expect(within(dl).getAllByRole('definition')[0]).toHaveTextContent(/^28,6%$/);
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

  describe('variação de +100% para cima vira "N vezes" (mesmo helper dos Destaques)', () => {
    const renderGasto = (value: number) =>
      render(
        <KpiStat
          label="Gasto"
          value={{ kind: 'money', cents: 891_347 }}
          goodWhen="down"
          delta={{ value, unit: 'percent', comparison: 'vs out/26', month: '2026-10' }}
        />,
      );

    it('abaixo de 100%: percentual e "vs out/26"', () => {
      renderGasto(0.994);
      expect(screen.getByText('+99,4%', { exact: false })).toHaveAttribute('data-tone', 'negative');
      expect(screen.getByText('vs out/26')).toBeInTheDocument();
      expect(screen.queryByText(/vezes/)).not.toBeInTheDocument();
    });

    it('exatamente 100%: "2 vezes o valor de out/26"', () => {
      renderGasto(1);
      const tone = screen.getByText('2 vezes');
      expect(tone).toHaveAttribute('data-tone', 'negative');
      expect(tone.querySelector('svg')).not.toBeNull();
      expect(screen.getByText('o valor de out/26')).toBeInTheDocument();
      expect(screen.queryByText('+100,0%', { exact: false })).not.toBeInTheDocument();
      expect(screen.getByText('2 vezes o valor de outubro (desfavorável)')).toHaveClass('sr-only');
    });

    it('acima de 100%: "3,5 vezes o valor de out/26" e frase completa no leitor de tela', () => {
      renderGasto(2.5);
      const tone = screen.getByText('3,5 vezes');
      expect(tone).toHaveAttribute('aria-hidden', 'true');
      expect(screen.getByText('o valor de out/26')).toHaveAttribute('aria-hidden', 'true');
      expect(screen.getByText('3,5 vezes o valor de outubro (desfavorável)')).toHaveClass(
        'sr-only',
      );
    });

    it('receita que mais que dobra é favorável', () => {
      render(
        <KpiStat
          label="Recebido"
          value={{ kind: 'money', cents: 1_248_000 }}
          delta={{ value: 1.4, unit: 'percent', comparison: 'vs out/26', month: '2026-10' }}
        />,
      );
      expect(screen.getByText('2,4 vezes')).toHaveAttribute('data-tone', 'positive');
      expect(screen.getByText('2,4 vezes o valor de outubro (favorável)')).toBeInTheDocument();
    });

    it('sem o mês comparado continua em percentual', () => {
      render(
        <KpiStat
          label="Gasto"
          value={{ kind: 'money', cents: 1 }}
          goodWhen="down"
          delta={{ value: 2.5, unit: 'percent', comparison: 'vs out/26' }}
        />,
      );
      expect(screen.getByText('+250,0%', { exact: false })).toBeInTheDocument();
    });
  });
});

describe('MoneyFigure na faixa de KPIs', () => {
  it('centavos menores, mas o leitor de tela ouve o valor inteiro', () => {
    render(<KpiStat label="Gasto" value={{ kind: 'money', cents: 891_347 }} />);
    const dd = screen.getAllByRole('definition')[0];
    if (!dd) throw new Error('dd ausente');
    // Visual: "R$ 8.913" + ",47" (aria-hidden); acessível: "R$ 8.913,47" inteiro.
    expect(within(dd).getByText(',47')).toHaveClass('text-text-subtle');
    expect(within(dd).getByText(/^R\$\s8\.913,47$/)).toHaveClass('sr-only');
  });
});
