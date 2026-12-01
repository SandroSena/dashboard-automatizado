/**
 * MSW para testes de componente: imita o contrato da API (`/api/me`, `/api/auth/*`), com
 * erros em problem+json como o servidor real.
 */
import type {
  InvitePreviewDto,
  MeResponse,
  Problem,
  SearchResponse,
  TransactionDto,
} from '@repo/shared';
import { http, HttpResponse, type JsonBodyType } from 'msw';
import { setupServer } from 'msw/node';
import { withAvatarUrl } from '@/lib/session';
import { fake, fakeHandlers, seedFake } from './fake-api';

export const SANDRO_ID = '0193a000-0000-7000-8000-000000000001';
export const LAURA_ID = '0193a000-0000-7000-8000-000000000002';
export const HOUSEHOLD_ID = '0193a000-0000-7000-8000-0000000000aa';

export const meSolo: MeResponse = {
  id: SANDRO_ID,
  email: 'sandro@exemplo.com',
  displayName: 'Sandro',
  avatarUrl: null,
  dashboardHintDismissedAt: '2026-11-01T12:00:00.000Z',
  households: [],
};

export const meCouple: MeResponse = {
  ...meSolo,
  households: [
    {
      id: HOUSEHOLD_ID,
      name: 'Casa',
      role: 'owner',
      members: [
        {
          userId: SANDRO_ID,
          displayName: 'Sandro',
          role: 'owner',
          joinedAt: '2026-11-01T12:00:00.000Z',
          joinOrder: 1,
          isCurrentUser: true,
          former: false,
          leftAt: null,
          avatarUrl: null,
        },
        {
          userId: LAURA_ID,
          displayName: 'Laura',
          role: 'member',
          joinedAt: '2026-11-02T12:00:00.000Z',
          joinOrder: 2,
          isCurrentUser: false,
          former: false,
          leftAt: null,
          avatarUrl: null,
        },
      ],
    },
  ],
};

export function problem(
  status: number,
  code: string,
  detail?: string,
  init: { headers?: Record<string, string>; errors?: Problem['errors'] } = {},
) {
  const body: Problem = {
    type: `urn:financas:problem:${code}`,
    title: 'Erro',
    status,
    code,
    ...(detail !== undefined ? { detail } : {}),
    ...(init.errors ? { errors: init.errors } : {}),
  };
  return HttpResponse.json(body, {
    status,
    headers: { 'content-type': 'application/problem+json', ...init.headers },
  });
}

/** Estado da "sessão" do servidor falso (o usuário é o mesmo da API falsa em memória). */
export const session = {
  get user(): MeResponse | null {
    return fake.user;
  },
  set user(value: MeResponse | null) {
    fake.user = value;
  },
  requests: [] as { method: string; path: string; body: JsonBodyType }[],
  reset() {
    this.user = null;
    this.requests = [];
    seedFake({ householdId: HOUSEHOLD_ID, sandroId: SANDRO_ID, lauraId: LAURA_ID });
  },
};

async function record(request: Request) {
  const url = new URL(request.url);
  let body: JsonBodyType;
  try {
    body = (await request.clone().json()) as JsonBodyType;
  } catch {
    body = null;
  }
  session.requests.push({ method: request.method, path: url.pathname, body });
}

// ─── Convites ────────────────────────────────────────────────────────────────────────────
export const INVITE_TOKEN = 'convite-valido-0123456789';
export const EXPIRED_TOKEN = 'convite-expirado-0123456789';

const invitePreviews: Record<string, InvitePreviewDto> = {
  [INVITE_TOKEN]: {
    status: 'pending',
    householdName: 'Casa',
    invitedByName: 'Laura',
    expiresAt: '2026-12-01T15:00:00.000Z',
    emailRestricted: false,
  },
  [EXPIRED_TOKEN]: {
    status: 'expired',
    householdName: null,
    invitedByName: null,
    expiresAt: '2026-11-01T15:00:00.000Z',
    emailRestricted: false,
  },
};

// ─── Busca ────────────────────────────────────────────────────────────────────────────────
export function transaction(overrides: Partial<TransactionDto> = {}): TransactionDto {
  return {
    id: '0193a000-0000-7000-8000-0000000000f1',
    context: 'personal',
    householdId: null,
    type: 'expense',
    amountCents: 4590,
    occurredOn: '2026-11-23',
    description: 'iFood',
    paymentMethod: 'pix',
    bank: 'nubank',
    category: {
      id: '0193a000-0000-7000-8000-0000000000c1',
      name: 'Restaurantes',
      kind: 'expense',
      systemKey: 'restaurants',
      colorIndex: 3,
      customColor: null,
    },
    paidByUserId: null,
    createdByUserId: SANDRO_ID,
    installment: null,
    recurringId: null,
    ...overrides,
  };
}

/** `results`/`resultTotal` da busca (contrato novo) a partir dos lançamentos avulsos. */
function withResults<T extends { total: number; items: TransactionDto[] }>(g: T) {
  return {
    ...g,
    results: g.items.map((t) => ({ transaction: t, purchase: null })),
    resultTotal: g.total,
  };
}

export const searchIfood: SearchResponse = {
  query: 'ifood',
  total: 3,
  resultTotal: 3,
  personal: withResults({ total: 1, items: [transaction()] }),
  households: [
    withResults({
      householdId: HOUSEHOLD_ID,
      householdName: 'Casa',
      total: 2,
      items: [
        transaction({
          id: '0193a000-0000-7000-8000-0000000000f2',
          context: 'household',
          householdId: HOUSEHOLD_ID,
          description: 'iFood — jantar',
          amountCents: 8840,
          paidByUserId: LAURA_ID,
        }),
        transaction({
          id: '0193a000-0000-7000-8000-0000000000f3',
          context: 'household',
          householdId: HOUSEHOLD_ID,
          description: 'iFood — almoço',
          amountCents: 5200,
          paidByUserId: SANDRO_ID,
        }),
      ],
    }),
  ],
};

const unauthenticated = () => problem(401, 'unauthenticated', 'Faça login para continuar.');

export const handlers = [
  http.patch('*/api/me', async ({ request }) => {
    await record(request);
    if (!session.user) return unauthenticated();
    const body = (await request.json()) as {
      displayName?: string;
      dashboardHintDismissed?: true;
    };
    session.user = {
      ...session.user,
      ...(body.displayName !== undefined ? { displayName: body.displayName.trim() } : {}),
      // Dispensar de novo mantém a primeira data (como a API).
      ...(body.dashboardHintDismissed
        ? {
            dashboardHintDismissedAt:
              session.user.dashboardHintDismissedAt ?? new Date().toISOString(),
          }
        : {}),
    };
    return HttpResponse.json(session.user);
  }),
  // Foto de perfil: o servidor falso não guarda bytes, só a URL nova (versão = agora).
  http.put('*/api/me/avatar', async ({ request }) => {
    await record(request);
    if (!session.user) return unauthenticated();
    const avatarUrl = `/api/users/${session.user.id}/avatar?v=${String(Date.now())}`;
    session.user = withAvatarUrl(session.user, avatarUrl);
    return HttpResponse.json({ avatarUrl });
  }),
  http.delete('*/api/me/avatar', async ({ request }) => {
    await record(request);
    if (!session.user) return unauthenticated();
    session.user = withAvatarUrl(session.user, null);
    return new HttpResponse(null, { status: 204 });
  }),
  http.post('*/api/invites/preview', async ({ request }) => {
    await record(request);
    const { token } = (await request.json()) as { token: string };
    const preview = invitePreviews[token];
    return preview
      ? HttpResponse.json(preview)
      : problem(404, 'not_found', 'Convite não encontrado');
  }),
  http.post('*/api/invites/accept', async ({ request }) => {
    await record(request);
    if (!session.user) return unauthenticated();
    const { token } = (await request.json()) as { token: string };
    if (invitePreviews[token]?.status !== 'pending') {
      return problem(409, 'conflict', 'Este convite não é mais válido');
    }
    session.user = { ...meCouple, displayName: session.user.displayName };
    return HttpResponse.json({ householdId: HOUSEHOLD_ID });
  }),
  http.get('*/api/search', async ({ request }) => {
    await record(request);
    if (!session.user) return unauthenticated();
    const q = new URL(request.url).searchParams.get('q') ?? '';
    return q.toLowerCase().includes('ifood')
      ? HttpResponse.json({ ...searchIfood, query: q })
      : HttpResponse.json({
          query: q,
          total: 0,
          resultTotal: 0,
          personal: { total: 0, items: [], results: [], resultTotal: 0 },
          households: [],
        } satisfies SearchResponse);
  }),
  http.get('*/api/me', async ({ request }) => {
    await record(request);
    return session.user
      ? HttpResponse.json(session.user)
      : problem(401, 'unauthenticated', 'Faça login para continuar.');
  }),
  http.post('*/api/auth/sign-in/email', async ({ request }) => {
    await record(request);
    const body = (await request.json()) as { email?: string; password?: string };
    if (body.email === 'sandro@exemplo.com' && body.password === 'senha-dev-financas') {
      session.user = meSolo;
      return HttpResponse.json({ redirect: false, user: { id: SANDRO_ID } });
    }
    return problem(401, 'invalid_email_or_password', 'E-mail ou senha inválidos.');
  }),
  http.post('*/api/auth/sign-up/email', async ({ request }) => {
    await record(request);
    const body = (await request.json()) as { name: string; email: string; inviteToken?: string };
    // Cadastro com convite válido já entra no casal (como a API).
    const base =
      body.inviteToken && invitePreviews[body.inviteToken]?.status === 'pending'
        ? meCouple
        : meSolo;
    session.user = { ...base, displayName: body.name, email: body.email };
    return HttpResponse.json({ user: { id: SANDRO_ID } });
  }),
  http.post('*/api/auth/sign-out', async ({ request }) => {
    await record(request);
    session.user = null;
    return HttpResponse.json({ success: true });
  }),
];

export const server = setupServer(...handlers, ...fakeHandlers);

session.reset();

export const findRequest = (method: string, path: string) =>
  session.requests.find((r) => r.method === method && r.path === path);
