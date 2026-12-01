/**
 * Foto de perfil (migração 0015): validação no domínio (tamanho e tipo pelos magic bytes — nunca
 * pelo que o cliente diz), casos de uso com o scope, visibilidade (o próprio + membro ativo do
 * casal; ex-membro e estranho não veem), GetMe/membros com a versão e exclusão de conta.
 */
import { describe, expect, it } from 'vitest';
import type { AccessScope } from '../../src/application/access-scope.js';
import { DeleteAccount } from '../../src/application/use-cases/account/delete-account.js';
import { GetAvatar } from '../../src/application/use-cases/account/get-avatar.js';
import { RemoveAvatar } from '../../src/application/use-cases/account/remove-avatar.js';
import { SetAvatar } from '../../src/application/use-cases/account/set-avatar.js';
import { GetMe } from '../../src/application/use-cases/get-me.js';
import { ListHouseholdMembers } from '../../src/application/use-cases/households/list-household-members.js';
import { Avatar, AVATAR_MAX_BYTES, detectAvatarMimeType } from '../../src/domain/avatar.js';
import { NotFoundError, ValidationError } from '../../src/domain/errors.js';
import { Household } from '../../src/domain/household.js';
import { avatarUrl } from '../../src/interfaces/http/dto.js';
import { InMemoryStore } from '../support/in-memory.js';

const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const ascii = (s: string) => Uint8Array.from(Array.from(s, (c) => c.charCodeAt(0)));
const WEBP = Uint8Array.from([...ascii('RIFF'), 0x24, 0x00, 0x00, 0x00, ...ascii('WEBPVP8 ')]);
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
const NOW = new Date('2026-11-30T15:00:00.123Z');

describe('detectAvatarMimeType (magic bytes)', () => {
  it('reconhece JPEG, PNG e WebP pelos primeiros bytes', () => {
    expect(detectAvatarMimeType(JPEG)).toBe('image/jpeg');
    expect(detectAvatarMimeType(PNG)).toBe('image/png');
    expect(detectAvatarMimeType(WEBP)).toBe('image/webp');
  });

  it('recusa SVG, GIF, texto, RIFF que não é WebP e assinaturas incompletas', () => {
    expect(detectAvatarMimeType(SVG)).toBeNull();
    expect(detectAvatarMimeType(ascii('GIF89a......'))).toBeNull();
    expect(detectAvatarMimeType(ascii('isto não é uma imagem'))).toBeNull();
    expect(
      detectAvatarMimeType(Uint8Array.from([...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WAVE')])),
    ).toBeNull();
    expect(detectAvatarMimeType(Uint8Array.from([0xff, 0xd8]))).toBeNull();
    expect(detectAvatarMimeType(PNG.slice(0, 7))).toBeNull();
    expect(detectAvatarMimeType(ascii('RIFF'))).toBeNull();
    expect(detectAvatarMimeType(new Uint8Array())).toBeNull();
  });
});

describe('Avatar.create', () => {
  const create = (content: Uint8Array) => Avatar.create({ userId: 'u', content, now: NOW });

  it('aceita até 100 KB e guarda o tipo detectado', () => {
    const big = new Uint8Array(AVATAR_MAX_BYTES);
    big.set(PNG);
    const avatar = create(big);
    expect(avatar.props.mimeType).toBe('image/png');
    expect(avatar.version).toBe(NOW.getTime());
  });

  it('vazio, acima de 100 KB ou tipo não aceito → ValidationError (422) no campo image', () => {
    const tooBig = new Uint8Array(AVATAR_MAX_BYTES + 1);
    tooBig.set(JPEG);
    for (const content of [new Uint8Array(), tooBig, SVG]) {
      let error: unknown;
      try {
        create(content);
      } catch (e) {
        error = e;
      }
      expect(error).toBeInstanceOf(ValidationError);
      expect((error as ValidationError).issues[0]?.field).toBe('image');
    }
  });
});

const sandro: AccessScope = { userId: 'sandro', householdIds: ['casa'] };
const laura: AccessScope = { userId: 'laura', householdIds: ['casa'] };
const ana: AccessScope = { userId: 'ana', householdIds: [] };

function setup() {
  const store = new InMemoryStore();
  for (const [id, name] of [
    ['sandro', 'Sandro'],
    ['laura', 'Laura'],
    ['ana', 'Ana'],
  ] as const) {
    store.users.set(id, { id, email: `${id}@exemplo.com`, displayName: name });
  }
  store.households.set(
    'casa',
    Household.create({
      id: 'casa',
      name: 'Casa',
      ownerId: 'sandro',
      now: new Date('2026-08-01'),
    }).addMember('laura', new Date('2026-08-02')),
  );
  const clock = { now: () => NOW };
  return {
    store,
    set: new SetAvatar(store, clock),
    get: new GetAvatar(store),
    remove: new RemoveAvatar(store),
  };
}

describe('casos de uso da foto', () => {
  it('dono troca, vê e remove (idempotente); o dono vem do scope', async () => {
    const { store, set, get, remove } = setup();
    const saved = await set.execute(sandro, PNG);
    expect(saved.props).toMatchObject({ userId: 'sandro', mimeType: 'image/png' });
    expect((await get.execute(sandro, 'sandro')).props.content).toEqual(PNG);
    await set.execute(sandro, JPEG);
    expect((await get.execute(sandro, 'sandro')).props.mimeType).toBe('image/jpeg');
    await remove.execute(sandro);
    await remove.execute(sandro);
    expect(store.avatars.has('sandro')).toBe(false);
    await expect(get.execute(sandro, 'sandro')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('SVG/texto não grava nada', async () => {
    const { store, set } = setup();
    await expect(set.execute(sandro, SVG)).rejects.toBeInstanceOf(ValidationError);
    expect(store.avatars.size).toBe(0);
  });

  it('parceiro ativo vê; estranho recebe o mesmo 404 de "não existe"', async () => {
    const { set, get } = setup();
    await set.execute(sandro, PNG);
    expect((await get.execute(laura, 'sandro')).props.mimeType).toBe('image/png');
    await expect(get.execute(ana, 'sandro')).rejects.toBeInstanceOf(NotFoundError);
    await expect(get.execute(ana, 'laura')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('ex-membro: não vê nem é visto; GetMe/membros mostram a versão só de ativos', async () => {
    const { store, set, get } = setup();
    await set.execute(sandro, PNG);
    await set.execute(laura, JPEG);
    const before = await new GetMe(store).execute(sandro);
    expect(before.avatarUpdatedAt).toEqual(NOW);
    expect(before.households[0]?.members.map((m) => m.avatarUpdatedAt)).toEqual([NOW, NOW]);

    const casa = store.households.get('casa');
    if (!casa) throw new Error('casa');
    store.households.set('casa', casa.leave('laura', new Date('2026-11-29')));
    const lauraAfter: AccessScope = { userId: 'laura', householdIds: [] };
    await expect(get.execute(lauraAfter, 'sandro')).rejects.toBeInstanceOf(NotFoundError);
    await expect(get.execute(sandro, 'laura')).rejects.toBeInstanceOf(NotFoundError);
    const members = await new ListHouseholdMembers(store).execute(sandro, 'casa');
    const former = members.find((m) => m.userId === 'laura');
    expect(former).toMatchObject({ former: true, avatarUpdatedAt: null });
    expect(members.find((m) => m.userId === 'sandro')?.avatarUpdatedAt).toEqual(NOW);
  });

  it('excluir conta apaga a foto', async () => {
    const { store, set } = setup();
    await set.execute(ana, WEBP);
    await new DeleteAccount(store, { now: () => NOW }).execute(ana, {
      confirmEmail: 'ana@exemplo.com',
    });
    expect(store.avatars.has('ana')).toBe(false);
  });
});

describe('avatarUrl', () => {
  it('versão em ms do updated_at; null sem foto', () => {
    expect(avatarUrl('0193a000-0000-7000-8000-000000000001', NOW)).toBe(
      `/api/users/0193a000-0000-7000-8000-000000000001/avatar?v=${String(NOW.getTime())}`,
    );
    expect(avatarUrl('x', null)).toBeNull();
  });
});
