import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AVATAR_INPUT_MAX_BYTES,
  AvatarImageError,
  blobToBase64,
  centerSquare,
  encodeWithinLimit,
  prepareAvatarImage,
} from './avatar-image';

const blobOf = (size: number, type: string) => new Blob([new Uint8Array(size)], { type });

describe('centerSquare', () => {
  it('paisagem: corta as laterais', () => {
    expect(centerSquare(4000, 3000)).toEqual({ sx: 500, sy: 0, side: 3000 });
  });
  it('retrato: corta em cima e embaixo', () => {
    expect(centerSquare(1080, 1920)).toEqual({ sx: 0, sy: 420, side: 1080 });
  });
  it('quadrada: fica igual', () => {
    expect(centerSquare(256, 256)).toEqual({ sx: 0, sy: 0, side: 256 });
  });
});

describe('encodeWithinLimit', () => {
  it('WebP que cabe na primeira qualidade', async () => {
    const encode = vi.fn((type: string) => Promise.resolve(blobOf(50_000, type)));
    const out = await encodeWithinLimit(encode, 102_400);
    expect(out.mimeType).toBe('image/webp');
    expect(encode).toHaveBeenCalledTimes(1);
  });

  it('navegador sem WebP (devolve PNG): passa a JPEG', async () => {
    const encode = vi.fn((type: string) =>
      Promise.resolve(blobOf(40_000, type === 'image/webp' ? 'image/png' : type)),
    );
    const out = await encodeWithinLimit(encode, 102_400);
    expect(out.mimeType).toBe('image/jpeg');
    expect(encode).toHaveBeenLastCalledWith('image/jpeg', 0.85);
  });

  it('acima de 100 KB: baixa a qualidade até caber', async () => {
    const encode = vi.fn((type: string, quality: number) =>
      Promise.resolve(blobOf(quality > 0.6 ? 150_000 : 90_000, type)),
    );
    const out = await encodeWithinLimit(encode, 102_400);
    expect(out.blob.size).toBe(90_000);
    expect(encode.mock.calls.map((c) => c[1])).toEqual([0.85, 0.75, 0.65, 0.55]);
  });

  it('nada cabe: erro de preparo', async () => {
    const encode = () => Promise.resolve(blobOf(500_000, 'image/webp'));
    await expect(encodeWithinLimit(encode, 102_400)).rejects.toMatchObject({ code: 'encode' });
  });
});

describe('blobToBase64', () => {
  it('base64 puro, sem prefixo data:', async () => {
    expect(await blobToBase64(new Blob([new Uint8Array([0x52, 0x49, 0x46, 0x46])]))).toBe(
      'UklGRg==',
    );
  });
});

describe('prepareAvatarImage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('recusa tipo fora de JPG/PNG/WebP sem tentar abrir', async () => {
    const file = new File(['GIF89a'], 'anim.gif', { type: 'image/gif' });
    await expect(prepareAvatarImage(file)).rejects.toMatchObject({
      code: 'type',
      message: 'Escolha uma foto JPG, PNG ou WebP.',
    });
  });

  it('recusa arquivo acima de 10 MB', async () => {
    const file = new File([new Uint8Array(AVATAR_INPUT_MAX_BYTES + 1)], 'grande.jpg', {
      type: 'image/jpeg',
    });
    await expect(prepareAvatarImage(file)).rejects.toMatchObject({ code: 'too_large' });
  });

  it('arquivo que não abre como imagem: mensagem amigável', async () => {
    vi.stubGlobal('createImageBitmap', () => Promise.reject(new Error('InvalidStateError')));
    // jsdom não decodifica imagens nem cria URL de blob: simula o navegador recusando o arquivo.
    const proto = HTMLImageElement.prototype as { decode?: () => Promise<void> };
    const originalDecode = proto.decode;
    proto.decode = () => Promise.reject(new Error('EncodingError'));
    const revoke = vi.fn();
    vi.stubGlobal(
      'URL',
      Object.assign(class extends URL {}, {
        createObjectURL: () => 'blob:x',
        revokeObjectURL: revoke,
      }),
    );
    try {
      const file = new File(['não é imagem'], 'foto.png', { type: 'image/png' });
      const error = await prepareAvatarImage(file).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(AvatarImageError);
      expect(error).toMatchObject({
        code: 'decode',
        message: 'Não foi possível abrir essa imagem. Tente outra foto.',
      });
      expect(revoke).toHaveBeenCalledWith('blob:x');
    } finally {
      proto.decode = originalDecode;
    }
  });
});
