import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ChoiceGroup } from './choice-group';
import { ConfirmDialog } from './confirm-dialog';
import { CopyField } from './copy-field';
import { Switch } from './switch';

function Choice() {
  const [value, setValue] = useState<'a' | 'b'>('a');
  return (
    <ChoiceGroup
      legend="Tipo"
      options={[
        { value: 'a', label: 'Despesa' },
        { value: 'b', label: 'Receita', disabled: false },
      ]}
      value={value}
      onValueChange={setValue}
      hint="Dica"
    />
  );
}

describe('ChoiceGroup', () => {
  it('é um grupo de rádios com legenda; setas trocam a opção', async () => {
    const user = userEvent.setup();
    render(<Choice />);
    expect(screen.getByRole('group', { name: 'Tipo' })).toHaveAccessibleDescription('Dica');
    await user.click(screen.getByRole('radio', { name: 'Despesa' }));
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'Receita' })).toBeChecked();
  });

  it('grade 2 × 2 / 4 colunas, sem nada marcado; erro com ícone, aria-invalid e foco no 1º', () => {
    const ref = { current: null as HTMLInputElement | null };
    render(
      <ChoiceGroup
        legend="Banco"
        layout="grid-2-4"
        options={[
          { value: 'bradesco', label: 'Bradesco' },
          { value: 'itau', label: 'Itaú' },
          { value: 'nubank', label: 'Nubank' },
          { value: 'other', label: 'Outros' },
        ]}
        value=""
        onValueChange={vi.fn()}
        inputRef={ref}
        hint="Dica"
        error="Escolha o banco."
      />,
    );
    const group = screen.getByRole('group', { name: 'Banco' });
    expect(group).toHaveAttribute('aria-invalid', 'true');
    expect(group).toHaveAccessibleDescription('Dica Escolha o banco.');
    const grid = screen.getByRole('radio', { name: 'Bradesco' }).closest('label')?.parentElement;
    expect(grid).toHaveClass('grid-cols-2', 'tablet:grid-cols-4', 'border-negative');
    for (const radio of screen.getAllByRole('radio')) expect(radio).not.toBeChecked();
    // O ref vai para o 1º rádio: é ele que o formulário foca quando há erro.
    expect(ref.current).toBe(screen.getByRole('radio', { name: 'Bradesco' }));
    expect(screen.getByText('Escolha o banco.').closest('p')?.querySelector('svg')).not.toBeNull();
  });
});

describe('CopyField', () => {
  it('copia e anuncia "copiado"', async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    render(<CopyField label="Link de convite" value="https://x/convite#abc" />);
    await user.click(screen.getByRole('button', { name: 'Copiar' }));
    expect(writeText).toHaveBeenCalledWith('https://x/convite#abc');
    expect(await screen.findByRole('button', { name: 'Copiado' })).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('Link de convite copiado.');
  });

  it('sem área de transferência, seleciona o texto e explica', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('negado'));
    render(<CopyField label="Token" value="fin_pat_x" />);
    await user.click(screen.getByRole('button', { name: 'Copiar' }));
    expect(await screen.findByRole('status')).toHaveTextContent(/use Ctrl\+C/);
  });
});

describe('ConfirmDialog', () => {
  it('alertdialog com Cancelar e ação desabilitável', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onOpenChange = vi.fn();
    render(
      <ConfirmDialog
        open
        onOpenChange={onOpenChange}
        title="Excluir?"
        description="Não dá para desfazer."
        confirmLabel="Excluir"
        onConfirm={onConfirm}
        confirmDisabled
        error="Falhou"
      />,
    );
    const dialog = screen.getByRole('alertdialog', { name: 'Excluir?' });
    expect(dialog).toHaveAccessibleDescription('Não dá para desfazer.');
    expect(screen.getByRole('button', { name: 'Excluir' })).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('Falhou');
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});

describe('Switch', () => {
  it('role switch com rótulo e descrição', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <Switch
        label="Mostrar arquivadas"
        description="Inclui as escondidas"
        checked={false}
        onCheckedChange={onChange}
      />,
    );
    const sw = screen.getByRole('switch', { name: 'Mostrar arquivadas' });
    expect(sw).toHaveAccessibleDescription('Inclui as escondidas');
    await user.click(sw);
    expect(onChange).toHaveBeenCalledWith(true);
  });
});
