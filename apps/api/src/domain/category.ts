import { sameContext, type FinancialContext } from './context.js';
import { ValidationError } from './errors.js';

export type CategoryKind = 'expense' | 'income';

/** Paleta categórica dos tokens (16 cores — Fase 5, opção C). */
export const CATEGORY_COLOR_COUNT = 16;

/** Cor livre guardada: `#rrggbb` minúsculo (CHECK `categories_custom_color_chk`). */
const CUSTOM_COLOR_RE = /^#[0-9a-f]{6}$/;

/**
 * Cor de uma categoria: paleta (`colorIndex`) **ou** livre (`customColor`), nunca as duas;
 * as duas `null` = "Sem cor" (neutra). O ajuste por tema é só no front.
 */
export interface CategoryColor {
  readonly colorIndex: number | null;
  readonly customColor: string | null;
}

export interface CategoryProps {
  readonly id: string;
  readonly context: FinancialContext;
  readonly kind: CategoryKind;
  /** Chave estável das categorias padrão (ADR 0012); `null` para categorias do usuário. */
  readonly systemKey: string | null;
  readonly name: string;
  readonly aliases: readonly string[];
  /** Índice da paleta (1–16) ou `null`. */
  readonly colorIndex: number | null;
  /** Cor livre `#rrggbb` (minúsculo) ou `null`. Exclusiva com `colorIndex`. */
  readonly customColor: string | null;
  readonly archivedAt: Date | null;
}

function validateName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length < 1 || trimmed.length > 40) {
    throw ValidationError.field('name', 'Nome da categoria deve ter entre 1 e 40 caracteres');
  }
  return trimmed;
}

function validateColor(color: {
  readonly colorIndex?: number | null | undefined;
  readonly customColor?: string | null | undefined;
}): CategoryColor {
  const colorIndex = color.colorIndex ?? null;
  const customColor = color.customColor == null ? null : color.customColor.trim().toLowerCase();
  if (
    colorIndex !== null &&
    (!Number.isInteger(colorIndex) || colorIndex < 1 || colorIndex > CATEGORY_COLOR_COUNT)
  ) {
    throw ValidationError.field('colorIndex', `Cor deve ser de 1 a ${CATEGORY_COLOR_COUNT}`);
  }
  if (customColor !== null && !CUSTOM_COLOR_RE.test(customColor)) {
    throw ValidationError.field('customColor', 'Cor personalizada deve estar no formato #rrggbb');
  }
  if (colorIndex !== null && customColor !== null) {
    throw ValidationError.field(
      'customColor',
      'Escolha uma cor da paleta ou uma cor personalizada, não as duas',
    );
  }
  return { colorIndex, customColor };
}

function normalizeAliases(aliases: readonly string[]): string[] {
  return [...new Set(aliases.map((a) => a.trim().toLowerCase()).filter((a) => a.length > 0))];
}

export class Category {
  private constructor(readonly props: CategoryProps) {}

  static create(
    input: Omit<CategoryProps, 'archivedAt' | 'customColor'> & {
      readonly customColor?: string | null | undefined;
    },
  ): Category {
    if (input.context.kind === 'household' && input.kind !== 'expense') {
      throw ValidationError.field('kind', 'O casal só tem categorias de despesa');
    }
    return new Category({
      ...input,
      name: validateName(input.name),
      aliases: normalizeAliases(input.aliases),
      ...validateColor(input),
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

  /**
   * Edita nome/cor/apelidos. Nunca altera `system_key` (ADR 0012) nem o tipo. Cor: informar
   * `colorIndex` e/ou `customColor` **substitui** a cor inteira (o omitido vira `null`) —
   * escolher uma da paleta zera a livre e vice-versa; `{ colorIndex: null }` = "Sem cor".
   */
  update(changes: {
    name?: string | undefined;
    colorIndex?: number | null | undefined;
    customColor?: string | null | undefined;
    aliases?: readonly string[] | undefined;
  }): Category {
    const colorChanged = changes.colorIndex !== undefined || changes.customColor !== undefined;
    return new Category({
      ...this.props,
      ...(changes.name !== undefined ? { name: validateName(changes.name) } : {}),
      ...(colorChanged ? validateColor(changes) : {}),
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

  get color(): CategoryColor {
    return { colorIndex: this.props.colorIndex, customColor: this.props.customColor };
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
