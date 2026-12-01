import { ValidationError } from './errors.js';

/** Teto da foto já decodificada: 100 KB (CHECK igual no banco, migração 0015). */
export const AVATAR_MAX_BYTES = 102_400;

export type AvatarMimeType = 'image/jpeg' | 'image/png' | 'image/webp';

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

const startsWith = (bytes: Uint8Array, signature: readonly number[], offset = 0): boolean =>
  bytes.length >= offset + signature.length && signature.every((b, i) => bytes[offset + i] === b);

const ascii = (text: string): number[] => Array.from(text, (c) => c.charCodeAt(0));

/**
 * Tipo da imagem pelos primeiros bytes ("magic bytes") — o tipo/nome que o cliente diz nunca
 * conta. Só JPEG (`FF D8 FF`), PNG (`89 50 4E 47 0D 0A 1A 0A`) e WebP (`RIFF????WEBP`); qualquer
 * outra coisa (SVG, GIF, HTML, texto) → `null`.
 */
export function detectAvatarMimeType(bytes: Uint8Array): AvatarMimeType | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWith(bytes, PNG_SIGNATURE)) return 'image/png';
  if (startsWith(bytes, ascii('RIFF')) && startsWith(bytes, ascii('WEBP'), 8)) return 'image/webp';
  return null;
}

export interface AvatarProps {
  readonly userId: string;
  readonly content: Uint8Array;
  readonly mimeType: AvatarMimeType;
  readonly updatedAt: Date;
}

/**
 * Foto de perfil (uma por usuário). Visível ao próprio usuário e a quem é membro **ativo** do
 * mesmo casal (RLS `user_avatars_select_pol`); trocar/remover só o dono.
 */
export class Avatar {
  private constructor(readonly props: AvatarProps) {}

  /** Valida tamanho (1 byte..100 KB) e tipo pelos bytes. Erros → 422. */
  static create(input: {
    readonly userId: string;
    readonly content: Uint8Array;
    readonly now: Date;
  }): Avatar {
    if (input.content.length === 0) {
      throw ValidationError.field('image', 'Envie uma imagem.');
    }
    if (input.content.length > AVATAR_MAX_BYTES) {
      throw ValidationError.field('image', 'A foto pode ter no máximo 100 KB.');
    }
    const mimeType = detectAvatarMimeType(input.content);
    if (!mimeType) {
      throw ValidationError.field('image', 'Use uma foto JPEG, PNG ou WebP.');
    }
    return new Avatar({
      userId: input.userId,
      content: input.content,
      mimeType,
      updatedAt: input.now,
    });
  }

  static restore(props: AvatarProps): Avatar {
    return new Avatar(props);
  }

  get version(): number {
    return this.props.updatedAt.getTime();
  }
}
