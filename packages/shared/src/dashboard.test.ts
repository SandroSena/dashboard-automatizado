import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HOUSEHOLD_LAYOUT,
  DEFAULT_PERSONAL_LAYOUT,
  householdWidgetIdSchema,
  newWidgetIds,
  personalWidgetIdSchema,
  saveDashboardLayoutBodySchema,
  upcomingInstallmentsResponseSchema,
  widgetAllowedSizes,
} from './dashboard.js';
import { meResponseSchema, updateMeBodySchema } from './me.js';

const HH = '01900000-0000-7000-8000-000000000001';

const body = (
  context: 'personal' | 'household',
  widgets: { id: string; visible: boolean; size?: 'sm' | 'md' | 'lg' }[],
) =>
  saveDashboardLayoutBodySchema.safeParse({
    context,
    ...(context === 'household' ? { householdId: HH } : {}),
    layout: { version: 1, widgets },
  });

describe('layout do painel', () => {
  it('todo bloco tem tamanhos permitidos', () => {
    for (const id of [...personalWidgetIdSchema.options, ...householdWidgetIdSchema.options]) {
      expect(widgetAllowedSizes[id].length).toBeGreaterThan(0);
    }
    expect(widgetAllowedSizes.summary).toEqual(['lg']);
    expect(widgetAllowedSizes['upcoming-installments']).toEqual(['sm', 'md']);
    expect(widgetAllowedSizes['household-summary']).toEqual(['lg']);
    expect(widgetAllowedSizes.settlements).toEqual(['md', 'lg']);
    expect(widgetAllowedSizes['recurring-forecast']).toEqual(['sm', 'md', 'lg']);
    expect(widgetAllowedSizes['household-recurring-forecast']).toEqual(['md', 'lg']);
  });

  it('aceita layout parcial (blocos faltando) com ids do contexto e tamanhos permitidos', () => {
    expect(
      body('personal', [
        { id: 'summary', visible: true, size: 'lg' },
        { id: 'upcoming-installments', visible: false, size: 'sm' },
        { id: 'evolution', visible: true },
      ]).success,
    ).toBe(true);
    expect(body('household', [{ id: 'paid-by-month', visible: true, size: 'md' }]).success).toBe(
      true,
    );
  });

  it('recusa bloco de outro contexto, repetido ou tamanho não permitido', () => {
    const wrongContext = body('personal', [{ id: 'settlements', visible: true }]);
    expect(wrongContext.success).toBe(false);
    expect(wrongContext.error?.issues[0]?.path).toEqual(['layout', 'widgets', 0, 'id']);

    expect(body('household', [{ id: 'summary', visible: true }]).success).toBe(false);
    expect(
      body('personal', [
        { id: 'evolution', visible: true },
        { id: 'evolution', visible: false },
      ]).success,
    ).toBe(false);
    const badSize = body('personal', [{ id: 'summary', visible: true, size: 'sm' }]);
    expect(badSize.error?.issues[0]?.path).toEqual(['layout', 'widgets', 0, 'size']);
    expect(body('household', [{ id: 'settlements', visible: true, size: 'sm' }]).success).toBe(
      false,
    );
    expect(
      body('personal', [{ id: 'upcoming-installments', visible: true, size: 'lg' }]).success,
    ).toBe(false);
  });

  it('layouts padrão (Fase 7): todos os blocos do contexto, válidos, na ordem do enum', () => {
    for (const [context, layout, ids] of [
      ['personal', DEFAULT_PERSONAL_LAYOUT, personalWidgetIdSchema.options],
      ['household', DEFAULT_HOUSEHOLD_LAYOUT, householdWidgetIdSchema.options],
    ] as const) {
      expect(layout.map((w) => w.id)).toEqual(ids);
      expect(
        body(
          context,
          layout.map((w) => ({ ...w })),
        ).success,
      ).toBe(true);
    }
    expect(DEFAULT_PERSONAL_LAYOUT.filter((w) => !w.visible).map((w) => w.id)).toEqual([
      'highlights',
      'cash-flow',
      'top-expenses',
    ]);
  });

  it('newWidgetIds: blocos do catálogo fora do layout salvo; nunca salvo → nenhum', () => {
    expect(newWidgetIds('personal', null)).toEqual([]);
    const fase5 = {
      version: 1 as const,
      widgets: [
        'summary',
        'evolution',
        'spending-by-category',
        'cash-flow',
        'top-expenses',
        'budget-vs-actual',
        'upcoming-installments',
      ].map((id) => ({ id, visible: true })),
    };
    expect(newWidgetIds('personal', fase5)).toEqual([
      'month-pace',
      'recurring-forecast',
      'month-days',
      'recent-transactions',
      'spending-by-bank',
      'highlights',
    ]);
    expect(
      newWidgetIds('household', {
        version: 1,
        widgets: [{ id: 'household-summary', visible: true }],
      }),
    ).toEqual([
      'household-pace',
      'household-by-category',
      'recent-household-expenses',
      'household-days',
      'household-recurring-forecast',
      'settlements',
      'paid-by-month',
      'household-highlights',
    ]);
    expect(
      newWidgetIds('personal', {
        version: 1,
        widgets: DEFAULT_PERSONAL_LAYOUT.map((w) => ({ ...w })),
      }),
    ).toEqual([]);
  });

  it('continua exigindo householdId no casal', () => {
    expect(
      saveDashboardLayoutBodySchema.safeParse({
        context: 'household',
        layout: { version: 1, widgets: [] },
      }).success,
    ).toBe(false);
  });
});

describe('próximas parcelas', () => {
  it('centavos inteiros (number), datas ISO', () => {
    const ok = upcomingInstallmentsResponseSchema.safeParse({
      context: 'personal',
      householdId: null,
      totalCents: 62_580,
      months: [{ month: '2026-12', totalCents: 31_290 }],
      items: [
        {
          transactionId: '01900000-0000-7000-8000-000000000002',
          groupId: '01900000-0000-7000-8000-000000000004',
          description: 'Seguro do carro (4/10)',
          categoryId: '01900000-0000-7000-8000-000000000003',
          amountCents: 31_290,
          date: '2026-12-08',
          installment: { number: 4, total: 10 },
        },
      ],
    });
    expect(ok.success).toBe(true);
  });
});

describe('PATCH /api/me', () => {
  it('pelo menos um campo; dica só com true', () => {
    expect(updateMeBodySchema.safeParse({}).success).toBe(false);
    expect(updateMeBodySchema.safeParse({ displayName: 'Laura' }).success).toBe(true);
    expect(updateMeBodySchema.safeParse({ dashboardHintDismissed: true }).success).toBe(true);
    expect(updateMeBodySchema.safeParse({ dashboardHintDismissed: false }).success).toBe(false);
  });

  it('me traz dashboardHintDismissedAt (nullable)', () => {
    const base = {
      id: HH,
      email: 'a@exemplo.com',
      displayName: 'A',
      avatarUrl: null,
      households: [],
    };
    expect(meResponseSchema.safeParse({ ...base, dashboardHintDismissedAt: null }).success).toBe(
      true,
    );
    expect(meResponseSchema.safeParse(base).success).toBe(false);
  });
});
