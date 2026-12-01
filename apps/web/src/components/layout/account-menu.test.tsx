import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AccountMenu, type AccountMenuProps } from './account-menu';

function setup(overrides: Partial<AccountMenuProps> = {}) {
  const props: AccountMenuProps = {
    displayName: 'Laura',
    email: 'laura@exemplo.com',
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
  const trigger = screen.getByRole('button', { name: 'Conta de Laura' });
  return { props, user, trigger };
}

describe('AccountMenu', () => {
  it('usa o display_name recebido por props (nunca nome fixo)', () => {
    const { trigger } = setup();
    expect(trigger).toHaveTextContent('Laura');
    expect(trigger).toHaveTextContent('L');
  });

  it('abre com clique e mostra identidade, preferências e Sair por último', async () => {
    const { user, trigger } = setup();
    await user.click(trigger);
    const menu = await screen.findByRole('menu', { name: 'Conta de Laura' });
    expect(menu).toHaveTextContent('laura@exemplo.com');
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
    expect(sheet).toHaveTextContent('laura@exemplo.com');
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

  describe('foto de perfil no menu', () => {
    const PHOTO_URL = 'data:image/png;base64,iVBORw0KGgo=';
    const file = () => new File(['foto'], 'eu.jpg', { type: 'image/jpeg' });
    const photoActions = () => ({ onFile: vi.fn(), onRemove: vi.fn() });

    it('sem foto: "Adicionar foto" logo abaixo da identidade, sem "Remover foto"', async () => {
      const photo = photoActions();
      const { user, trigger } = setup({ photo });
      await user.click(trigger);
      const items = await screen.findAllByRole('menuitem');
      expect(items[0]).toHaveAccessibleName('Adicionar foto');
      expect(screen.queryByRole('menuitem', { name: 'Remover foto' })).not.toBeInTheDocument();
    });

    it('o seletor fica fora do menu: escolher o arquivo chama onFile e o menu fecha', async () => {
      const photo = photoActions();
      const { user, trigger } = setup({ photo });
      await user.click(trigger);
      await user.click(await screen.findByRole('menuitem', { name: 'Adicionar foto' }));
      await waitFor(() => {
        expect(screen.queryByRole('menu')).not.toBeInTheDocument();
      });
      expect(trigger).toHaveFocus();
      await user.upload(
        screen.getByLabelText('Escolher foto de perfil pelo menu da conta'),
        file(),
      );
      expect(photo.onFile).toHaveBeenCalledWith(expect.objectContaining({ name: 'eu.jpg' }));
    });

    it('com foto: "Trocar foto" e "Remover foto" (direto, sem confirmação)', async () => {
      const photo = photoActions();
      const { user, trigger } = setup({ photo, avatarUrl: PHOTO_URL });
      await user.click(trigger);
      expect(await screen.findByRole('menuitem', { name: 'Trocar foto' })).toBeVisible();
      await user.click(screen.getByRole('menuitem', { name: 'Remover foto' }));
      expect(photo.onRemove).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });

    it('enviando: avatar do botão esmaecido, ocupado, e itens desabilitados', async () => {
      const { user, trigger } = setup({
        photo: { ...photoActions(), uploading: true },
        avatarUrl: PHOTO_URL,
      });
      expect(trigger).toHaveAttribute('aria-busy', 'true');
      expect(trigger.querySelector('[data-avatar]')).toHaveClass('opacity-70');
      await user.click(trigger);
      expect(await screen.findByRole('menuitem', { name: 'Trocar foto' })).toHaveAttribute(
        'aria-disabled',
        'true',
      );
    });

    it('na folha do celular: "Adicionar foto" fecha a folha e o arquivo vai para onFile', async () => {
      const photo = photoActions();
      const { user, trigger } = setup({ photo, presentation: 'sheet', compact: true });
      await user.click(trigger);
      const sheet = await screen.findByRole('dialog', { name: 'Conta' });
      await user.click(within(sheet).getByRole('button', { name: 'Adicionar foto' }));
      await waitFor(() => {
        expect(screen.queryByRole('dialog', { name: 'Conta' })).not.toBeInTheDocument();
      });
      await user.upload(
        screen.getByLabelText('Escolher foto de perfil pelo menu da conta'),
        file(),
      );
      expect(photo.onFile).toHaveBeenCalledTimes(1);
    });
  });
});
