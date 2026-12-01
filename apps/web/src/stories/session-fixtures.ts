import type { MeResponse } from '@repo/shared';

/** `/api/me` fictícios para as stories das telas logadas (mesmos do seed de dev). */
export const meSandroSolo: MeResponse = {
  id: '0193a000-0000-7000-8000-000000000001',
  email: 'sandro@exemplo.com',
  displayName: 'Sandro',
  avatarUrl: null,
  dashboardHintDismissedAt: '2026-11-01T12:00:00.000Z',
  households: [],
};

export const meSandroCasal: MeResponse = {
  ...meSandroSolo,
  households: [
    {
      id: '0193a000-0000-7000-8000-0000000000aa',
      name: 'Casa',
      role: 'owner',
      members: [
        {
          userId: meSandroSolo.id,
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
          userId: '0193a000-0000-7000-8000-000000000002',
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
