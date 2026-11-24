import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { textIs } from '@/test/text';
import { MoneyText } from './money-text';

describe('MoneyText', () => {
  it('formata centavos em BRL com algarismos tabulares', () => {
    render(<MoneyText cents={356_653} />);
    const el = screen.getByText(textIs('R$ 3.566,53'));
    expect(el).toHaveClass('tabular-nums');
  });

  it('usa o sinal de menos tipográfico em despesas', () => {
    render(<MoneyText cents={-240_000} />);
    expect(screen.getByText(textIs('−R$ 2.400,00'))).toBeInTheDocument();
  });

  it('mostra "+" com sign="always" e colore com tone="semantic"', () => {
    render(
      <>
        <MoneyText cents={1_248_000} sign="always" tone="semantic" />
        <MoneyText cents={-891_347} tone="semantic" />
        <MoneyText cents={0} tone="semantic" />
      </>,
    );
    expect(screen.getByText(textIs('+R$ 12.480,00'))).toHaveClass('text-positive');
    expect(screen.getByText(textIs('−R$ 8.913,47'))).toHaveClass('text-negative');
    const zero = screen.getByText(textIs('R$ 0,00'));
    expect(zero).not.toHaveClass('text-positive');
    expect(zero).not.toHaveClass('text-negative');
  });

  it('omite o sinal com sign="none"', () => {
    render(<MoneyText cents={-1_000} sign="none" />);
    expect(screen.getByText(textIs('R$ 10,00'))).toBeInTheDocument();
  });

  it('no modo compacto expõe o valor completo ao leitor de tela', () => {
    render(<MoneyText cents={1_234_567} compact />);
    const visible = screen.getByText(textIs('R$ 12,3 mil'));
    expect(visible).toHaveAttribute('aria-hidden', 'true');
    const full = screen.getByText(textIs('R$ 12.345,67'));
    expect(full).toHaveClass('sr-only');
  });

  it('aceita bigint', () => {
    render(<MoneyText cents={123_456_789_012n} />);
    expect(screen.getByText(textIs('R$ 1.234.567.890,12'))).toBeInTheDocument();
  });
});
