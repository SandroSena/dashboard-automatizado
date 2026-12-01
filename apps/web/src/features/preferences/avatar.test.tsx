import { waitFor } from '@testing-library/react';
import { http } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as AvatarImageModule from '@/lib/avatar-image';
import { AvatarImageError, prepareAvatarImage } from '@/lib/avatar-image';
import { withAvatarUrl } from '@/lib/session';
import { findRequest, meSolo, problem, server, session } from '@/test/api-mocks';
import { renderApp } from '@/test/render-app';

// O redimensionamento (canvas) não existe no jsdom: o preparo é testado à parte
// (`lib/avatar-image.test.ts`); aqui só o fluxo da tela.
vi.mock('@/lib/avatar-image', async (importOriginal) => {
  const actual = await importOriginal<typeof AvatarImageModule>();
  return { ...actual, prepareAvatarImage: vi.fn() };
});

const prepare = vi.mocked(prepareAvatarImage);
const AVATAR = `/api/users/${meSolo.id}/avatar?v=1764547200000`;
const photo = () => new File(['foto'], 'eu.jpg', { type: 'image/jpeg' });

beforeEach(() => {
  prepare.mockResolvedValue({
    base64: 'UklGRg==',
    blob: new Blob(['RIFF'], { type: 'image/webp' }),
    mimeType: 'image/webp',
  });
  // jsdom não cria URL de blob (a prévia durante o envio usa uma).
  URL.createObjectURL = vi.fn(() => 'blob:previa');
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  prepare.mockReset();
});

describe('Preferências — Foto de perfil', () => {
  it('sem foto: "Adicionar foto", sem "Remover"', async () => {
    session.user = meSolo;
    const { screen } = renderApp('/preferencias');
    expect(
      await screen.findByRole('button', { name: /Adicionar foto/ }),
    ).toHaveAccessibleDescription(/Aparece no menu da conta/);
    expect(screen.queryByRole('button', { name: 'Remover' })).not.toBeInTheDocument();
  });

  it('escolher a foto prepara, envia com PUT e a foto aparece no menu da conta', async () => {
    session.user = meSolo;
    const { user, screen } = renderApp('/preferencias');
    await screen.findByRole('button', { name: /Adicionar foto/ });

    await user.upload(screen.getByLabelText('Escolher foto de perfil'), photo());

    expect(await screen.findByText('Foto atualizada')).toBeInTheDocument();
    expect(prepare).toHaveBeenCalledWith(expect.objectContaining({ name: 'eu.jpg' }));
    expect(findRequest('PUT', '/api/me/avatar')?.body).toEqual({ image: 'UklGRg==' });
    expect(await screen.findByRole('button', { name: 'Remover' })).toBeEnabled();
    const trigger = screen.getByRole('button', { name: 'Conta de Sandro' });
    await waitFor(() => {
      expect(trigger.querySelector('img')?.getAttribute('src')).toMatch(
        /^\/api\/users\/.+\/avatar\?v=\d+$/,
      );
    });
  });

  it('remover: DELETE direto, sem confirmação, e volta às iniciais', async () => {
    session.user = withAvatarUrl(meSolo, AVATAR);
    const { user, screen } = renderApp('/preferencias');
    const trigger = await screen.findByRole('button', { name: 'Conta de Sandro' });
    expect(trigger.querySelector('img')).toHaveAttribute('src', AVATAR);

    await user.click(await screen.findByRole('button', { name: 'Remover' }));

    expect(await screen.findByText('Foto removida')).toBeInTheDocument();
    expect(findRequest('DELETE', '/api/me/avatar')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Remover' })).not.toBeInTheDocument();
    expect(trigger.querySelector('img')).toBeNull();
    expect(screen.getByRole('button', { name: /Adicionar foto/ })).toHaveFocus();
  });

  it('422 do servidor: mostra o motivo e a foto não muda', async () => {
    session.user = meSolo;
    server.use(
      http.put('*/api/me/avatar', () =>
        problem(422, 'validation_failed', 'Dados inválidos.', {
          errors: [{ path: 'body.image', message: 'A foto pode ter no máximo 100 KB.' }],
        }),
      ),
    );
    const { user, screen } = renderApp('/preferencias');
    await screen.findByRole('button', { name: /Adicionar foto/ });

    await user.upload(screen.getByLabelText('Escolher foto de perfil'), photo());

    expect(await screen.findByText('Não foi possível trocar a foto')).toBeInTheDocument();
    expect(screen.getByText('A foto pode ter no máximo 100 KB.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remover' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Conta de Sandro' }).querySelector('img')).toBeNull();
  });

  it('imagem que o navegador não abre: mensagem amigável e nada é enviado', async () => {
    session.user = meSolo;
    prepare.mockRejectedValue(new AvatarImageError('decode'));
    const { user, screen } = renderApp('/preferencias');
    await screen.findByRole('button', { name: /Adicionar foto/ });

    await user.upload(screen.getByLabelText('Escolher foto de perfil'), photo());

    expect(
      await screen.findByText('Não foi possível abrir essa imagem. Tente outra foto.'),
    ).toBeInTheDocument();
    expect(findRequest('PUT', '/api/me/avatar')).toBeUndefined();
  });
});
