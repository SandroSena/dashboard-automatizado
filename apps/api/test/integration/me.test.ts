import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { meResponseSchema } from '@repo/shared';
import { createHarness, createHouseholdFixture, getMe, registerUser } from '../support/harness.js';

const h = createHarness();

beforeEach(() => h.reset());
afterAll(() => h.close());

describe('GET /api/me', () => {
  it('sem sessão → 401 problem+json', async () => {
    const res = await getMe(h.server);
    expect(res.statusCode).toBe(401);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.json()).toMatchObject({ code: 'unauthenticated', instance: '/api/me' });
  });

  it('cookie inválido → 401', async () => {
    const res = await getMe(h.server, 'financas.session_token=forjado.assinatura');
    expect(res.statusCode).toBe(401);
  });

  it('sem casal: dados da sessão e lista de casais vazia', async () => {
    const sandro = await registerUser(h.server, 'sandro@exemplo.com', 'Sandro');
    const res = await getMe(h.server, sandro.cookie);
    expect(res.statusCode).toBe(200);
    const body = meResponseSchema.parse(res.json());
    expect(body).toEqual({
      id: sandro.id,
      email: 'sandro@exemplo.com',
      displayName: 'Sandro',
      households: [],
    });
  });

  it('casal: membros na ordem de entrada (cor fixa), "Você" do ponto de vista de quem vê', async () => {
    const sandro = await registerUser(h.server, 'sandro@exemplo.com', 'Sandro');
    const laura = await registerUser(h.server, 'laura@exemplo.com', 'Laura');
    const householdId = await createHouseholdFixture(h, 'Casa', [sandro.id, laura.id]);

    const asLaura = meResponseSchema.parse((await getMe(h.server, laura.cookie)).json());
    expect(asLaura.displayName).toBe('Laura');
    expect(asLaura.households).toHaveLength(1);
    const [casa] = asLaura.households;
    expect(casa).toMatchObject({ id: householdId, name: 'Casa', role: 'member' });
    expect(casa?.members.map((m) => [m.displayName, m.joinOrder, m.role, m.isCurrentUser])).toEqual(
      [
        ['Sandro', 1, 'owner', false],
        ['Laura', 2, 'member', true],
      ],
    );

    // Mesma cor para os dois: Sandro é sempre o 1, Laura o 2.
    const asSandro = meResponseSchema.parse((await getMe(h.server, sandro.cookie)).json());
    expect(asSandro.households[0]?.role).toBe('owner');
    expect(asSandro.households[0]?.members.map((m) => [m.userId, m.joinOrder])).toEqual([
      [sandro.id, 1],
      [laura.id, 2],
    ]);
  });

  it('isolamento: membro de outro casal não vê o casal nem os membros dele', async () => {
    const sandro = await registerUser(h.server, 'sandro@exemplo.com', 'Sandro');
    const laura = await registerUser(h.server, 'laura@exemplo.com', 'Laura');
    const ana = await registerUser(h.server, 'ana@exemplo.com', 'Ana');
    const bruno = await registerUser(h.server, 'bruno@exemplo.com', 'Bruno');
    await createHouseholdFixture(h, 'Casa', [sandro.id, laura.id]);
    const deles = await createHouseholdFixture(h, 'Apê', [ana.id, bruno.id]);

    const asAna = meResponseSchema.parse((await getMe(h.server, ana.cookie)).json());
    expect(asAna.households.map((x) => x.id)).toEqual([deles]);
    const names = asAna.households.flatMap((x) => x.members.map((m) => m.displayName));
    expect(names).not.toContain('Sandro');
    expect(names).not.toContain('Laura');
  });
});
