import { AVATAR_MAX_BYTES, AVATAR_MIME_TYPES } from '@repo/shared';

/**
 * Preparo da foto de perfil no navegador (sem tela de recorte): corta um quadrado no centro,
 * reduz para 512×512 com reamostragem de qualidade e codifica em WebP (JPEG se o navegador não
 * gerar WebP), baixando a qualidade até caber em 100 KB. Isso é só preparo — tipo e tamanho são
 * validados no servidor.
 */

/**
 * Lado da foto enviada (px): o maior círculo (64px) em tela 3x pede 192px e o do cabeçalho
 * (40px) pede 120px — 512 sobra para o navegador reduzir com nitidez (256 ficava mole no 3x).
 */
export const AVATAR_SIZE = 512;
/** Teto do arquivo escolhido (antes de reduzir): fotos de celular passam de 5 MB. */
export const AVATAR_INPUT_MAX_BYTES = 10 * 1024 * 1024;
/** Valor do `accept` do campo de arquivo. */
export const AVATAR_ACCEPT = AVATAR_MIME_TYPES.join(',');

/** Qualidades tentadas, da melhor para a menor, até caber no teto. */
export const AVATAR_QUALITIES = [0.92, 0.86, 0.8, 0.72, 0.64, 0.55, 0.45, 0.35] as const;

export type AvatarImageErrorCode = 'type' | 'too_large' | 'decode' | 'encode';

const MESSAGES: Record<AvatarImageErrorCode, string> = {
  type: 'Escolha uma foto JPG, PNG ou WebP.',
  too_large: 'Essa foto é grande demais. Escolha uma de até 10 MB.',
  decode: 'Não foi possível abrir essa imagem. Tente outra foto.',
  encode: 'Não foi possível preparar a foto neste navegador. Tente outra imagem.',
};

export class AvatarImageError extends Error {
  readonly code: AvatarImageErrorCode;
  constructor(code: AvatarImageErrorCode) {
    super(MESSAGES[code]);
    this.name = 'AvatarImageError';
    this.code = code;
  }
}

export interface PreparedAvatar {
  /** Base64 puro (sem `data:…;base64,`) — o corpo do `PUT /api/me/avatar`. */
  base64: string;
  blob: Blob;
  mimeType: 'image/webp' | 'image/jpeg';
}

/** Quadrado central de uma imagem `width`×`height` (recorte da origem). */
export function centerSquare(width: number, height: number) {
  const side = Math.min(width, height);
  return {
    sx: Math.round((width - side) / 2),
    sy: Math.round((height - side) / 2),
    side,
  };
}

type Encoder = (type: 'image/webp' | 'image/jpeg', quality: number) => Promise<Blob | null>;

/**
 * Tenta WebP; se o navegador devolver outro tipo (Safari antigo gera PNG), passa a JPEG. Desce a
 * qualidade até caber em `maxBytes`. Nada coube → `encode`.
 */
export async function encodeWithinLimit(
  encode: Encoder,
  maxBytes: number = AVATAR_MAX_BYTES,
): Promise<{ blob: Blob; mimeType: 'image/webp' | 'image/jpeg' }> {
  const probe = await encode('image/webp', AVATAR_QUALITIES[0]);
  const mimeType = probe?.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
  for (const [i, quality] of AVATAR_QUALITIES.entries()) {
    const blob = i === 0 && mimeType === 'image/webp' ? probe : await encode(mimeType, quality);
    if (blob && blob.type === mimeType && blob.size > 0 && blob.size <= maxBytes) {
      return { blob, mimeType };
    }
  }
  throw new AvatarImageError('encode');
}

/** Base64 puro dos bytes (em blocos: `String.fromCharCode` estoura a pilha com arquivo grande). */
export async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

interface Decoded {
  source: CanvasImageSource;
  width: number;
  height: number;
  close: () => void;
}

/** `createImageBitmap` (respeita a rotação do EXIF); sem ele, um `<img>` via URL temporária. */
async function decode(file: File): Promise<Decoded> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        close: () => {
          bitmap.close();
        },
      };
    } catch {
      // Alguns navegadores recusam a opção ou o formato: tenta pelo <img>.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return {
      source: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      close: () => {
        URL.revokeObjectURL(url);
      },
    };
  } catch {
    URL.revokeObjectURL(url);
    throw new AvatarImageError('decode');
  }
}

/**
 * Lados intermediários da redução em passos de metade (sem `resizeQuality`): reduzir 3000 → 512
 * de uma vez no canvas pula pixels (serrilhado e moiré); de metade em metade cada passo usa
 * todos os pixels. Para quando a próxima metade ficaria abaixo do alvo.
 */
export function stepDownSizes(side: number, target: number): number[] {
  const steps: number[] = [];
  let current = side;
  while (Math.floor(current / 2) >= target) {
    current = Math.floor(current / 2);
    steps.push(current);
  }
  return steps;
}

function canvasOf(side: number) {
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new AvatarImageError('encode');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  return { canvas, ctx };
}

interface Resized {
  source: CanvasImageSource;
  close: () => void;
}

/**
 * Quadrado central já no tamanho final. 1º: `createImageBitmap` com `resizeQuality: 'high'`
 * (reamostragem do navegador, a melhor). Sem suporte (ou se a opção for ignorada): passos de
 * metade no canvas com suavização alta; o último passo (até 2× o alvo) fica para o desenho final.
 */
async function resizeSquare(image: Decoded, target: number): Promise<Resized> {
  const { sx, sy, side } = centerSquare(image.width, image.height);
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(image.source, sx, sy, side, side, {
        resizeWidth: target,
        resizeHeight: target,
        resizeQuality: 'high',
      });
      if (bitmap.width === target && bitmap.height === target) {
        return {
          source: bitmap,
          close: () => {
            bitmap.close();
          },
        };
      }
      bitmap.close();
    } catch {
      // Navegador sem as opções de redimensionar: segue para os passos no canvas.
    }
  }
  let source: CanvasImageSource = image.source;
  let from = { sx, sy, side };
  for (const step of stepDownSizes(side, target)) {
    const { canvas, ctx } = canvasOf(step);
    ctx.drawImage(source, from.sx, from.sy, from.side, from.side, 0, 0, step, step);
    source = canvas;
    from = { sx: 0, sy: 0, side: step };
  }
  // O desenho final recorta `from` de `source`: embrulha num canvas do tamanho exato só se preciso.
  if (from.sx === 0 && from.sy === 0 && from.side === target) {
    return { source, close: () => undefined };
  }
  const { canvas, ctx } = canvasOf(target);
  ctx.drawImage(source, from.sx, from.sy, from.side, from.side, 0, 0, target, target);
  return { source: canvas, close: () => undefined };
}

/** Prepara o arquivo escolhido para o `PUT /api/me/avatar`. Erros → `AvatarImageError`. */
export async function prepareAvatarImage(file: File): Promise<PreparedAvatar> {
  if (!(AVATAR_MIME_TYPES as readonly string[]).includes(file.type)) {
    throw new AvatarImageError('type');
  }
  if (file.size > AVATAR_INPUT_MAX_BYTES) throw new AvatarImageError('too_large');

  const image = await decode(file);
  let resized: Resized | null = null;
  try {
    if (image.width < 1 || image.height < 1) throw new AvatarImageError('decode');
    resized = await resizeSquare(image, AVATAR_SIZE);
    const square = resized.source;
    const { canvas, ctx } = canvasOf(AVATAR_SIZE);

    const draw = (opaque: boolean) => {
      ctx.clearRect(0, 0, AVATAR_SIZE, AVATAR_SIZE);
      // JPEG não tem transparência: PNG com fundo transparente ficaria preto (o branco aqui é
      // conteúdo da imagem, não cor de interface).
      if (opaque) {
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, AVATAR_SIZE, AVATAR_SIZE);
      }
      ctx.drawImage(square, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
    };

    let drawnOpaque: boolean | null = null;
    const encode: Encoder = (type, quality) => {
      const opaque = type === 'image/jpeg';
      if (drawnOpaque !== opaque) {
        draw(opaque);
        drawnOpaque = opaque;
      }
      return new Promise((resolve) => {
        canvas.toBlob(resolve, type, quality);
      });
    };

    const { blob, mimeType } = await encodeWithinLimit(encode);
    return { blob, mimeType, base64: await blobToBase64(blob) };
  } finally {
    resized?.close();
    image.close();
  }
}
