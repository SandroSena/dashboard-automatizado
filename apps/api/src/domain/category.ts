import { sameContext, type FinancialContext } from './context.js';
import { ValidationError } from './errors.js';

export type CategoryKind = 'expense' | 'income';

/** Paleta categórica dos tokens (`chart-1` … `chart-8`). */
export const CATEGORY_COLOR_COUNT = 8;

export interface CategoryProps {
  readonly id: string;
  readonly context: FinancialContext;
  readonly kind: CategoryKind;
  /** Chave estável das categorias padrão (ADR 0012); `null` para categorias do usuário. */
  readonly systemKey: string | null;
  readonly name: string;
  readonly aliases: readonly string[];
  readonly colorIndex: number;
  readonly archivedAt: Date | null;
}

function validateName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length < 1 || trimmed.length > 40) {
    throw ValidationError.field('name', 'Nome da categoria deve ter entre 1 e 40 caracteres');
  }
  return trimmed;
}

function validateColor(colorIndex: number): number {
  if (!Number.isInteger(colorIndex) || colorIndex < 1 || colorIndex > CATEGORY_COLOR_COUNT) {
    throw ValidationError.field('colorIndex', `Cor deve ser de 1 a ${CATEGORY_COLOR_COUNT}`);
  }
  return colorIndex;
}

/**
 * Cor de uma categoria nova escolhida pelo servidor: o primeiro índice da paleta que nenhuma
 * categoria ativa do contexto usa; se todos estiverem em uso, o menos usado (empate → menor
 * índice). Recebe os `colorIndex` das categorias ativas do mesmo contexto.
 */
export function pickCategoryColor(usedColorIndexes: readonly number[]): number {
  const counts = new Array<number>(CATEGORY_COLOR_COUNT + 1).fill(0);
  for (const c of usedColorIndexes) {
    if (Number.isInteger(c) && c >= 1 && c <= CATEGORY_COLOR_COUNT)
      counts[c] = (counts[c] ?? 0) + 1;
  }
  let best = 1;
  for (let i = 2; i <= CATEGORY_COLOR_COUNT; i++) {
    if ((counts[i] ?? 0) < (counts[best] ?? 0)) best = i;
  }
  return best;
}

function normalizeAliases(aliases: readonly string[]): string[] {
  return [...new Set(aliases.map((a) => a.trim().toLowerCase()).filter((a) => a.length > 0))];
}

export class Category {
  private constructor(readonly props: CategoryProps) {}

  static create(input: Omit<CategoryProps, 'archivedAt'>): Category {
    if (input.context.kind === 'household' && input.kind !== 'expense') {
      throw ValidationError.field('kind', 'O casal só tem categorias de despesa');
    }
    return new Category({
      ...input,
      name: validateName(input.name),
      aliases: normalizeAliases(input.aliases),
      colorIndex: validateColor(input.colorIndex),
      archivedAt: null,
    });
  }

  static restore(props: CategoryProps): Category {
    return new Category(props);
  }

  get id(): string {
    return this.props.id;
  }

  get kind(): CategoryKind {
    return this.props.kind;
  }

  get context(): FinancialContext {
    return this.props.context;
  }

  get isArchived(): boolean {
    return this.props.archivedAt !== null;
  }

  belongsTo(context: FinancialContext): boolean {
    return sameContext(this.props.context, context);
  }

  rename(name: string): Category {
    return new Category({ ...this.props, name: validateName(name) });
  }

  /** Edita nome/cor/apelidos. Nunca altera `system_key` (ADR 0012) nem o tipo. */
  update(changes: { name?: string; colorIndex?: number; aliases?: readonly string[] }): Category {
    return new Category({
      ...this.props,
      ...(changes.name !== undefined ? { name: validateName(changes.name) } : {}),
      ...(changes.colorIndex !== undefined
        ? { colorIndex: validateColor(changes.colorIndex) }
        : {}),
      ...(changes.aliases !== undefined ? { aliases: normalizeAliases(changes.aliases) } : {}),
    });
  }

  archive(now: Date): Category {
    return this.isArchived ? this : new Category({ ...this.props, archivedAt: now });
  }

  unarchive(): Category {
    return this.isArchived ? new Category({ ...this.props, archivedAt: null }) : this;
  }

  get systemKey(): string | null {
    return this.props.systemKey;
  }

  get name(): string {
    return this.props.name;
  }

  /** Nome, apelido ou `system_key` batem com o termo (usado pelo MCP). */
  matches(term: string): boolean {
    const t = term.trim().toLowerCase();
    return (
      this.props.name.toLowerCase() === t ||
      this.props.aliases.includes(t) ||
      this.props.systemKey === t
    );
  }
}
