import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { PasswordField, TextField } from './text-field';

describe('TextField', () => {
  it('associa rótulo, dica e erro ao campo', () => {
    render(<TextField label="E-mail" hint="Use o da sua conta." error="E-mail inválido." />);
    const input = screen.getByLabelText('E-mail');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Use o da sua conta. E-mail inválido.');
  });

  it('sem erro, não marca aria-invalid', () => {
    render(<TextField label="Nome" />);
    expect(screen.getByLabelText('Nome')).not.toHaveAttribute('aria-invalid');
  });
});

describe('PasswordField', () => {
  it('"Mostrar senha" é um botão alternável que controla o campo', async () => {
    const user = userEvent.setup();
    render(<PasswordField label="Senha" />);
    const input = screen.getByLabelText('Senha');
    const toggle = screen.getByRole('button', { name: 'Mostrar senha' });
    expect(toggle).toHaveAttribute('aria-controls', input.id);
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await user.click(toggle);
    expect(input).toHaveAttribute('type', 'text');
    await user.click(toggle);
    expect(input).toHaveAttribute('type', 'password');
  });
});
