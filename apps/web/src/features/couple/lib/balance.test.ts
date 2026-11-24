import type { HouseholdBalanceDto } from '@repo/shared';
import { describe, expect, it } from 'vitest';
import { formatMoney } from '@/lib/format';
import { plain } from '@/test/text';
import { balanceSentence, pendingSentence } from './balance';

const SANDRO = '0193a000-0000-7000-8000-000000000001';
const LAURA = '0193a000-0000-7000-8000-000000000002';

const member = (
  userId: string,
  displayName: string,
  joinOrder: number,
  isCurrentUser: boolean,
) => ({
  userId,
  displayName,
  joinOrder,
  isCurrentUser,
  former: false,
  paidCents: 0,
  shareCents: 0,
  settlementsPaidCents: 0,
  settlementsReceivedCents: 0,
  netCents: 0,
});

function balance(
  overrides: Partial<HouseholdBalanceDto>,
  viewer: 'sandro' | 'laura',
): HouseholdBalanceDto {
  return {
    householdId: '0193a000-0000-7000-8000-0000000000aa',
    status: 'owed',
    debtorUserId: LAURA,
    creditorUserId: SANDRO,
    amountCents: 61235,
    viewerRole: viewer === 'sandro' ? 'creditor' : 'debtor',
    since: null,
    members: [
      member(SANDRO, 'Sandro', 1, viewer === 'sandro'),
      member(LAURA, 'Laura', 2, viewer === 'laura'),
    ],
    ...overrides,
  };
}

const money = (c: number) => plain(formatMoney(c));

describe('balanceSentence', () => {
  it('do ponto de vista de quem recebe', () => {
    expect(balanceSentence(balance({}, 'sandro'), money).text).toBe(
      'Laura deve R$ 612,35 para você',
    );
  });

  it('do ponto de vista de quem deve', () => {
    expect(balanceSentence(balance({}, 'laura'), money).text).toBe(
      'Você deve R$ 612,35 para Sandro',
    );
  });

  it('quites', () => {
    const s = balanceSentence(
      balance(
        { status: 'settled', amountCents: 0, debtorUserId: null, creditorUserId: null },
        'sandro',
      ),
      money,
    );
    expect(s).toMatchObject({ kind: 'settled', text: 'Vocês estão quites' });
  });

  it('rotula ex-membro', () => {
    const b = balance({}, 'sandro');
    b.members = b.members.map((m) => (m.userId === LAURA ? { ...m, former: true } : m));
    expect(balanceSentence(b, money).text).toBe('Laura (ex-membro) deve R$ 612,35 para você');
  });
});

describe('pendingSentence', () => {
  it('monta a frase do bloqueio ao sair', () => {
    expect(pendingSentence('you_owe', 'R$ 10,00', 'Laura')).toBe('Você deve R$ 10,00 para Laura');
    expect(pendingSentence('owed_to_you', 'R$ 10,00', 'Laura')).toBe(
      'Laura deve R$ 10,00 para você',
    );
  });
});
