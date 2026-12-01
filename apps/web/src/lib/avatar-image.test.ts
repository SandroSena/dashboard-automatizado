import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AVATAR_INPUT_MAX_BYTES,
  AVATAR_SIZE,
  AvatarImageError,
  blobToBase64,
  centerSquare,
  encodeWithinLimit,
  prepareAvatarImage,
  stepDownSizes,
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
    expect(encode).toHaveBeenLastCalledWith('image/jpeg', 0.92);
  });

  it('acima de 100 KB: baixa a qualidade até caber', async () => {
    const encode = vi.fn((type: string, quality: number) =>
      Promise.resolve(blobOf(quality > 0.75 ? 150_000 : 90_000, type)),
    );
    const out = await encodeWithinLimit(encode, 102_400);
    expect(out.blob.size).toBe(90_000);
    expect(encode.mock.calls.map((c) => c[1])).toEqual([0.92, 0.86, 0.8, 0.72]);
  });

  it('nada cabe: erro de preparo', async () => {
    const encode = () => Promise.resolve(blobOf(500_000, 'image/webp'));
    await expect(encodeWithinLimit(encode, 102_400)).rejects.toMatchObject({ code: 'encode' });
  });
});

describe('stepDownSizes', () => {
  it('foto de celular (3000 → 512): metades até antes de passar do alvo', () => {
    expect(stepDownSizes(3000, 512)).toEqual([1500, 750]);
  });
  it('lado que é potência exata do alvo termina nele', () => {
    expect(stepDownSizes(2048, 512)).toEqual([1024, 512]);
  });
  it('já menor que 2× o alvo (ou menor que o alvo): nenhum passo', () => {
    expect(stepDownSizes(900, 512)).toEqual([]);
    expect(stepDownSizes(240, 512)).toEqual([]);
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

  describe('redução (canvas simulado: o jsdom não desenha)', () => {
    const drawImage = vi.fn();
    const contexts: { canvas: HTMLCanvasElement }[] = [];
    let restore: () => void;

    const photo = () =>
      new File([new Uint8Array(2_000_000)], 'celular.jpg', { type: 'image/jpeg' });

    function stubCanvas() {
      const proto = HTMLCanvasElement.prototype;
      const getContext = proto.getContext.bind(proto);
      const toBlob = proto.toBlob.bind(proto);
      proto.getContext = function (this: HTMLCanvasElement) {
        contexts.push({ canvas: this });
        return {
          drawImage,
          clearRect: vi.fn(),
          fillRect: vi.fn(),
          imageSmoothingEnabled: false,
          imageSmoothingQuality: 'low',
        } as unknown as CanvasRenderingContext2D;
      } as unknown as typeof proto.getContext;
      proto.toBlob = function (cb: BlobCallback, type?: string) {
        cb(new Blob([new Uint8Array(60_000)], { type: type ?? 'image/png' }));
      };
      restore = () => {
        proto.getContext = getContext;
        proto.toBlob = toBlob;
      };
    }

    afterEach(() => {
      restore();
      drawImage.mockReset();
      contexts.length = 0;
    });

    it('usa createImageBitmap com resizeQuality "high" sobre o quadrado central (512×512)', async () => {
      stubCanvas();
      const decoded = { width: 4000, height: 3000, close: vi.fn() };
      const resized = { width: AVATAR_SIZE, height: AVATAR_SIZE, close: vi.fn() };
      const cib = vi.fn().mockResolvedValueOnce(decoded).mockResolvedValueOnce(resized);
      vi.stubGlobal('createImageBitmap', cib);

      const out = await prepareAvatarImage(photo());

      expect(AVATAR_SIZE).toBe(512);
      expect(cib).toHaveBeenNthCalledWith(1, expect.any(File), { imageOrientation: 'from-image' });
      expect(cib).toHaveBeenNthCalledWith(2, decoded, 500, 0, 3000, 3000, {
        resizeWidth: 512,
        resizeHeight: 512,
        resizeQuality: 'high',
      });
      // O desenho final só copia o bitmap já reduzido, sem reamostrar de novo.
      expect(drawImage).toHaveBeenCalledTimes(1);
      expect(drawImage).toHaveBeenCalledWith(resized, 0, 0, 512, 512);
      expect(contexts.at(-1)?.canvas.width).toBe(512);
      expect(out.mimeType).toBe('image/webp');
      expect(resized.close).toHaveBeenCalled();
      expect(decoded.close).toHaveBeenCalled();
    });

    it('sem as opções de redimensionar: reduz em passos de metade no canvas', async () => {
      stubCanvas();
      const decoded = { width: 4000, height: 3000, close: vi.fn() };
      const cib = vi
        .fn()
        .mockResolvedValueOnce(decoded)
        .mockRejectedValueOnce(new TypeError('resizeQuality não suportado'));
      vi.stubGlobal('createImageBitmap', cib);

      await prepareAvatarImage(photo());

      const sizes = drawImage.mock.calls.map((c: unknown[]) => c.slice(1));
      expect(sizes).toEqual([
        [500, 0, 3000, 3000, 0, 0, 1500, 1500],
        [0, 0, 1500, 1500, 0, 0, 750, 750],
        [0, 0, 750, 750, 0, 0, 512, 512],
        [0, 0, 512, 512],
      ]);
      expect(drawImage.mock.calls[0]?.[0]).toBe(decoded);
    });
  });
});
