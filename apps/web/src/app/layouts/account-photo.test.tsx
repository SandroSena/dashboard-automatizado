import { waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as AvatarImageModule from '@/lib/avatar-image';
import { DESKTOP_QUERY } from '@/hooks/use-media-query';
import { prepareAvatarImage } from '@/lib/avatar-image';
import { withAvatarUrl } from '@/lib/session';
import { findRequest, meSolo, session } from '@/test/api-mocks';
import { setMedia } from '@/test/match-media';
import { renderApp } from '@/test/render-app';

// O canvas não existe no jsdom: o preparo é testado em `lib/avatar-image.test.ts`.
vi.mock('@/lib/avatar-image', async (importOriginal) => {
  const actual = await importOriginal<typeof AvatarImageModule>();
  return { ...actual, prepareAvatarImage: vi.fn() };
});

const AVATAR = `/api/users/${meSolo.id}/avatar?v=1764547200000`;

beforeEach(() => {
  vi.mocked(prepareAvatarImage).mockResolvedValue({
    base64: 'UklGRg==',
    blob: new Blob(['RIFF'], { type: 'image/webp' }),
    mimeType: 'image/webp',
  });
  URL.createObjectURL = vi.fn(() => 'blob:previa');
  URL.revokeObjectURL = vi.fn();
});

describe('Menu da conta — foto de perfil sem ir a Preferências', () => {
  it('desktop: abrir o menu → "Adicionar foto" → envia e a foto aparece no cabeçalho', async () => {
    setMedia(DESKTOP_QUERY, true);
    session.user = meSolo;
    const { user, screen } = renderApp('/categorias');
    const trigger = await screen.findByRole('button', { name: 'Conta de Sandro' });
    await user.click(trigger);
    await user.click(await screen.findByRole('menuitem', { name: 'Adicionar foto' }));

    await user.upload(
      screen.getByLabelText('Escolher foto de perfil pelo menu da conta'),
      new File(['foto'], 'eu.jpg', { type: 'image/jpeg' }),
    );

    expect(await screen.findByText('Foto atualizada')).toBeInTheDocument();
    expect(findRequest('PUT', '/api/me/avatar')?.body).toEqual({ image: 'UklGRg==' });
    await waitFor(() => {
      expect(trigger.querySelector('img')?.getAttribute('src')).toMatch(
        /^\/api\/users\/.+\/avatar\?v=\d+$/,
      );
    });
    expect(trigger).not.toHaveAttribute('aria-busy');
  });

  it('celular (folha): "Remover foto" faz DELETE direto e o cabeçalho volta às iniciais', async () => {
    session.user = withAvatarUrl(meSolo, AVATAR);
    const { user, screen } = renderApp('/categorias');
    const trigger = await screen.findByRole('button', { name: 'Conta de Sandro' });
    expect(trigger.querySelector('img')).toHaveAttribute('src', AVATAR);
    await user.click(trigger);
    const sheet = await screen.findByRole('dialog', { name: 'Conta' });
    expect(within(sheet).getByRole('button', { name: 'Trocar foto' })).toBeVisible();
    await user.click(within(sheet).getByRole('button', { name: 'Remover foto' }));

    expect(await screen.findByText('Foto removida')).toBeInTheDocument();
    expect(findRequest('DELETE', '/api/me/avatar')).toBeDefined();
    expect(trigger.querySelector('img')).toBeNull();
  });
});
