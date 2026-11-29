import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TOOL_INPUT_SCHEMAS, type ToolName } from '../src/index.js';
import { FakeBackend, LAURA, SANDRO } from './fake-backend.js';
import { connect, textOf } from './helpers.js';

interface Frase {
  frase: string;
  tool?: ToolName;
  args?: Record<string, unknown>;
  ask?: boolean;
  pergunta?: string;
  /** Estado inicial do backend falso (ex.: categoria pessoal que a frase renomeia). */
  setup?: {
    categories?: { name: string; kind?: 'expense' | 'income'; aliases?: string[] }[];
    /** Compras parceladas pessoais já lançadas (consultas de parcelas). */
    purchases?: {
      description: string;
      amount_cents: number;
      installments: number;
      occurred_on: string;
    }[];
  };
  expect?: {
    /** Tools sem lançamento (categorias): confere o `structuredContent` (parcial). */
    structured?: Record<string, unknown>;
    textContains?: string;
    systemKey?: string;
    context?: 'personal' | 'household';
    paidBy?: 'self' | 'Laura';
    amounts?: number[];
    installments?: number;
    occurredOn?: string;
    /** Banco de todas as parcelas lançadas (`null` = casal, que não tem banco). */
    bank?: 'bradesco' | 'itau' | 'nubank' | 'other' | null;
    text?: string;
  };
}

const corpus = JSON.parse(
  readFileSync(new URL('./fixtures/frases.json', import.meta.url), 'utf8'),
) as { today: string; frases: Frase[] };

describe('corpus de frases (frases.json)', () => {
  it('tem ao menos 25 frases, com chamadas e perguntas', () => {
    expect(corpus.frases.length).toBeGreaterThanOrEqual(25);
    expect(corpus.frases.filter((f) => f.ask).length).toBeGreaterThanOrEqual(5);
    // Banco só no pessoal: todo lançamento pessoal informa e confere o banco; o casal nunca.
    for (const f of corpus.frases.filter((x) => x.tool === 'add_transaction')) {
      if (f.args?.context === 'household') {
        expect(f.args.bank, f.frase).toBeUndefined();
        expect(f.expect?.bank, f.frase).toBeNull();
      } else {
        expect(f.args?.bank, f.frase).toBeTruthy();
        expect(f.expect?.bank, f.frase).toBe(f.args?.bank);
      }
    }
    for (const f of corpus.frases) {
      if (f.ask) expect(f.pergunta, f.frase).toBeTruthy();
      else expect(f.tool && f.args, f.frase).toBeTruthy();
    }
  });

  const calls = corpus.frases.filter((f) => !f.ask);

  it.each(calls.map((f) => [f.frase, f] as const))('args válidos no schema: %s', (_, f) => {
    const schema = TOOL_INPUT_SCHEMAS[f.tool as ToolName];
    const parsed = schema.safeParse(f.args);
    expect(parsed.success, JSON.stringify(parsed.error?.issues)).toBe(true);
  });

  it.each(calls.map((f) => [f.frase, f] as const))('executa pela tool: %s', async (_, f) => {
    const backend = new FakeBackend({ extraCategories: f.setup?.categories ?? [] });
    for (const [i, p] of (f.setup?.purchases ?? []).entries()) {
      const parcels = await backend.createTransaction({
        context: 'personal',
        type: 'expense',
        amountCents: p.amount_cents,
        categoryId: backend.personalCategories[0]?.id ?? '',
        occurredOn: p.occurred_on,
        description: p.description,
        bank: 'nubank',
        installments: p.installments,
      });
      // Ids fixos para frases que editam uma parcela: compra i, parcela n.
      for (const t of parcels) {
        t.id = `3000000${String(i)}-0000-7000-8000-${String(t.installment?.number ?? 0).padStart(12, '0')}`;
      }
    }
    const { client, close } = await connect({ backend, canWrite: true, today: corpus.today });
    try {
      const result = await client.callTool({ name: f.tool as string, arguments: f.args ?? {} });
      expect(result.isError, textOf(result)).toBeFalsy();
      const e = f.expect;
      if (!e) return;
      if (e.textContains) expect(textOf(result)).toContain(e.textContains);
      if (e.structured) {
        expect(result.structuredContent).toMatchObject(e.structured);
        if (e.text) expect(textOf(result)).toBe(e.text);
        return;
      }
      const created = backend.transactions;
      expect(created.length).toBeGreaterThan(0);
      const first = created[0];
      if (!first) return;
      if (e.systemKey) expect(first.category.systemKey).toBe(e.systemKey);
      if (e.context) expect(first.context).toBe(e.context);
      if (e.paidBy) expect(first.paidByUserId).toBe(e.paidBy === 'self' ? SANDRO : LAURA);
      if (e.context === 'personal') expect(first.paidByUserId).toBeNull();
      if (e.amounts) expect(created.map((t) => t.amountCents)).toEqual(e.amounts);
      if (e.installments) expect(created).toHaveLength(e.installments);
      if (e.occurredOn) expect(first.occurredOn).toBe(e.occurredOn);
      if (e.bank !== undefined) {
        expect(new Set(created.map((t) => t.bank))).toEqual(new Set([e.bank]));
      }
      if (e.text) expect(textOf(result)).toBe(e.text);
    } finally {
      await close();
    }
  });
});
