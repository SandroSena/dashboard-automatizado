import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AccountMenu, type AccountMenuProps } from './account-menu';

function setup(overrides: Partial<AccountMenuProps> = {}) {
  const props: AccountMenuProps = {
    displayName: 'Marina',
    email: 'marina@exemplo.com',
    member: 2,
    theme: 'system',
    onThemeChange: vi.fn(),
    accent: 'azul-tinta',
    onAccentChange: vi.fn(),
    onOpenPreferences: vi.fn(),
    onOpenConnectors: vi.fn(),
    activeConnectors: 2,
    onOpenCouple: vi.fn(),
    partnerName: 'Sandro',
    onSignOut: vi.fn(),
    ...overrides,
  };
  const user = userEvent.setup();
  render(<AccountMenu {...props} />);
  const trigger = screen.getByRole('button', { name: 'Conta de Marina' });
  return { props, user, trigger };
}

describe('AccountMenu', () => {
  it('usa o display_name recebido por props (nunca nome fixo)', () => {
    const { trigger } = setup();
    expect(trigger).toHaveTextContent('Marina');
    expect(trigger).toHaveTextContent('M');
  });

  it('abre com clique e mostra identidade, preferências e Sair por último', async () => {
    const { user, trigger } = setup();
    await user.click(trigger);
    const menu = await screen.findByRole('menu', { name: 'Conta de Marina' });
    expect(menu).toHaveTextContent('marina@exemplo.com');
    expect(screen.getByRole('menuitemradio', { name: 'Automático' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(screen.getByRole('menuitemradio', { name: 'Azul-tinta' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(
      screen.getByRole('menuitem', { name: /Tokens do Claude e conectores/ }),
    ).toHaveTextContent('2 ativos');
    expect(screen.getByRole('menuitem', { name: /Espaço do casal/ })).toHaveTextContent(
      'com Sandro',
    );
    const items = screen.getAllByRole('menuitem');
    expect(items.at(-1)).toHaveAccessibleName('Sair');
  });

  it('abre pelo teclado, navega com setas e Esc devolve o foco ao avatar', async () => {
    const { user, trigger } = setup();
    trigger.focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('menu');
    const first = screen.getByRole('menuitemradio', { name: 'Claro' });
    await waitFor(() => {
      expect(first).toHaveFocus();
    });
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitemradio', { name: 'Escuro' })).toHaveFocus();
    await user.keyboard('{End}');
    expect(screen.getByRole('menuitem', { name: 'Sair' })).toHaveFocus();
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    });
    expect(trigger).toHaveFocus();
  });

  it('troca tema e destaque sem fechar o menu', async () => {
    const { user, trigger, props } = setup();
    await user.click(trigger);
    await user.click(await screen.findByRole('menuitemradio', { name: 'Escuro' }));
    expect(props.onThemeChange).toHaveBeenCalledWith('dark');
    await user.click(screen.getByRole('menuitemradio', { name: 'Musgo' }));
    expect(props.onAccentChange).toHaveBeenCalledWith('musgo');
    expect(screen.getByRole('menu')).toBeInTheDocument();
  });

  it('"Sair" chama o callback e fecha', async () => {
    const { user, trigger, props } = setup();
    await user.click(trigger);
    await user.click(await screen.findByRole('menuitem', { name: 'Sair' }));
    expect(props.onSignOut).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    });
  });

  it('sem casal não mostra "com <nome>"', async () => {
    const { user, trigger } = setup({ partnerName: undefined });
    await user.click(trigger);
    expect(await screen.findByRole('menuitem', { name: 'Espaço do casal' })).not.toHaveTextContent(
      'com',
    );
  });

  it('no mobile abre o mesmo conteúdo numa folha (dialog) com Sair', async () => {
    const { user, trigger, props } = setup({ presentation: 'sheet', compact: true });
    await user.click(trigger);
    const sheet = await screen.findByRole('dialog', { name: 'Conta' });
    expect(sheet).toHaveTextContent('marina@exemplo.com');
    await user.click(screen.getByRole('radio', { name: 'Escuro' }));
    expect(props.onThemeChange).toHaveBeenCalledWith('dark');
    await user.click(screen.getByRole('button', { name: 'Sair' }));
    expect(props.onSignOut).toHaveBeenCalled();
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(trigger).toHaveFocus();
  });
});
