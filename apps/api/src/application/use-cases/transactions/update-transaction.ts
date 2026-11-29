import type { Category } from '../../../domain/category.js';
import { CivilDate } from '../../../domain/civil-date.js';
import { NotFoundError, ValidationError } from '../../../domain/errors.js';
import {
  hasInstallmentSuffix,
  installmentBaseDescription,
} from '../../../domain/installment-purchase.js';
import type {
  Bank,
  PaymentMethod,
  Transaction,
  TransactionChanges,
  TransactionType,
} from '../../../domain/transaction.js';
import type { AccessScope } from '../../access-scope.js';
import type { ScopedRepositories, UnitOfWork } from '../../ports/repositories.js';
import { requireHousehold } from '../../support.js';
import type { TransactionView } from './transaction-view.js';

/**
 * Numa série parcelada: `this` = só esta parcela; `following` = esta e as próximas
 * (`installment_number >=`); `all` = todas as parcelas da compra. Em lançamento não parcelado
 * `following`/`all` valem como `this`.
 */
export type UpdateScope = 'this' | 'following' | 'all';

export interface UpdateTransactionInput {
  readonly type?: TransactionType | undefined;
  readonly amountCents?: number | undefined;
  readonly categoryId?: string | undefined;
  readonly occurredOn?: string | undefined;
  readonly description?: string | undefined;
  readonly paymentMethod?: PaymentMethod | null | undefined;
  /** Troca o banco — só pessoal (não aceita voltar a vazio; casal → erro de validação). */
  readonly bank?: Bank | undefined;
  readonly paidByUserId?: string | undefined;
  /** Padrão `this`. */
  readonly scope?: UpdateScope | undefined;
}

export interface UpdateTransactionResult extends TransactionView {
  /** Quantos lançamentos (parcelas) foram alterados — 1 com `scope=this`. */
  readonly updatedCount: number;
}

/**
 * Valor, data e tipo mudam o plano da compra (soma das parcelas, datas mensais, categoria do
 * tipo): só parcela a parcela.
 */
export const BATCH_FORBIDDEN_MESSAGE =
  'Valor, data e tipo só podem ser alterados numa parcela por vez';

/**
 * Edita um lançamento — ou, num parcelado com `scope` following/all, as parcelas da mesma compra
 * (categoria, descrição, forma de pagamento, banco e quem pagou). O contexto não muda. Tudo na
 * mesma transação de banco: uma parcela inválida desfaz o lote inteiro.
 */
export class UpdateTransaction {
  constructor(private readonly uow: UnitOfWork) {}

  async execute(
    scope: AccessScope,
    id: string,
    input: UpdateTransactionInput,
  ): Promise<UpdateTransactionResult> {
    return await this.uow.run(scope, async (repos) => {
      const current = await repos.transactions.findById(scope, id);
      if (!current) throw new NotFoundError('Lançamento');
      const ctx = current.context;
      const household =
        ctx.kind === 'household' ? await requireHousehold(repos, scope, ctx.householdId) : null;

      const installment = current.props.installment;
      const mode = installment ? (input.scope ?? 'this') : 'this';
      if (
        mode !== 'this' &&
        (input.type !== undefined ||
          input.amountCents !== undefined ||
          input.occurredOn !== undefined)
      ) {
        throw ValidationError.field('scope', BATCH_FORBIDDEN_MESSAGE);
      }

      const targets =
        mode === 'this' || !installment
          ? [current]
          : (
              await repos.transactions.listInstallments(
                scope,
                installment.groupId,
                mode === 'all' ? 1 : installment.number,
              )
            ).filter((t) => sameContext(t, current));

      const changes: TransactionChanges = {
        ...(input.type !== undefined ? { type: input.type } : {}),
        ...(input.amountCents !== undefined ? { amountCents: input.amountCents } : {}),
        ...(input.occurredOn !== undefined
          ? { occurredOn: CivilDate.parse(input.occurredOn, 'occurredOn') }
          : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.paymentMethod !== undefined ? { paymentMethod: input.paymentMethod } : {}),
        ...(input.bank !== undefined ? { bank: input.bank } : {}),
        ...(input.paidByUserId !== undefined ? { paidByUserId: input.paidByUserId } : {}),
      };

      const categories = new CategoryCache(repos, scope);
      let edited: TransactionView | null = null;
      for (const target of targets) {
        const category = await categories.get(input.categoryId ?? target.categoryId);
        const updated = target.revise(batchChanges(changes, target, mode, input.description), {
          category,
          household,
        });
        await repos.transactions.update(scope, updated);
        if (updated.id === current.id) edited = { transaction: updated, category };
      }
      // A parcela pedida está sempre no lote (mesmo grupo, número >= o dela).
      if (!edited) throw new NotFoundError('Lançamento');
      return { ...edited, updatedCount: targets.length };
    });
  }
}

/**
 * Em lote, a descrição digitada vale como **base** da compra: o sufixo "(n/t)" (se veio) é
 * descartado e cada parcela que já tinha sufixo recebe o dela — senão "(3/10)" seria copiado
 * para todas.
 */
function batchChanges(
  changes: TransactionChanges,
  target: Transaction,
  mode: UpdateScope,
  description: string | undefined,
): TransactionChanges {
  const installment = target.props.installment;
  if (mode === 'this' || description === undefined || !installment) return changes;
  const base = installmentBaseDescription(description);
  return {
    ...changes,
    description: hasInstallmentSuffix(target.props.description)
      ? `${base} (${String(installment.number)}/${String(installment.total)})`
      : base,
  };
}

function sameContext(a: Transaction, b: Transaction): boolean {
  const x = a.context;
  const y = b.context;
  return x.kind === 'personal'
    ? y.kind === 'personal' && x.ownerId === y.ownerId
    : y.kind === 'household' && x.householdId === y.householdId;
}

/** Categorias do lote: uma consulta por id distinto. */
class CategoryCache {
  private readonly byId = new Map<string, Category>();
  constructor(
    private readonly repos: ScopedRepositories,
    private readonly scope: AccessScope,
  ) {}

  async get(id: string): Promise<Category> {
    const cached = this.byId.get(id);
    if (cached) return cached;
    const category = await this.repos.categories.findById(this.scope, id);
    if (!category) throw new NotFoundError('Categoria');
    this.byId.set(id, category);
    return category;
  }
}
