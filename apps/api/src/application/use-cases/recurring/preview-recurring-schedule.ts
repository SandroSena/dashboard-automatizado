import { CivilDate } from '../../../domain/civil-date.js';
import { NotFoundError } from '../../../domain/errors.js';
import { chargesFrom, firstChargeForNew } from '../../../domain/recurring-expense.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import type { Clock } from '../../ports/system.js';
import { todayIn } from '../../support.js';
import { recurringCanceled } from './update-recurring-expense.js';

export interface PreviewRecurringScheduleInput {
  /** Obrigatório sem `recurringId`; na edição, omitido = o dia atual. */
  readonly dayOfMonth?: number | undefined;
  /** Sem `recurringId`: padrão hoje. Na edição: padrão o início atual. */
  readonly startsOn?: string | undefined;
  /** Edição: prevê a partir do cursor do recorrente (mesma regra do PATCH). */
  readonly recurringId?: string | undefined;
}

export interface RecurringSchedulePreview {
  readonly firstOccurrenceOn: CivilDate;
  readonly nextOccurrences: CivilDate[];
  /** A 1ª cobrança já venceu (≤ hoje): salvar lança na hora. */
  readonly generatesOnSave: boolean;
}

/** Quantas datas a prévia devolve (o mesmo número do DTO do recorrente). */
export const PREVIEW_OCCURRENCES = 3;

/**
 * Prévia das datas de cobrança **antes de salvar** (ADR 0027), sem gravar nada: criação usa a
 * mesma agenda do `RecurringExpense.create` (≥ max(início, hoje); mês curto → último dia) e a
 * edição a do `revise` (cursor atual; trocar o dia recalcula o mês ainda não cobrado).
 * Recorrente fora do scope → 404; cancelado → 409 `recurring_canceled`.
 */
export class PreviewRecurringSchedule {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(
    scope: AccessScope,
    input: PreviewRecurringScheduleInput,
  ): Promise<RecurringSchedulePreview> {
    const today = todayIn(this.clock);
    const startsOn = input.startsOn ? CivilDate.parse(input.startsOn, 'startsOn') : undefined;
    let first: CivilDate;
    let dayOfMonth: number;
    if (input.recurringId) {
      const id = input.recurringId;
      const current = await this.uow.run(scope, (repos) => repos.recurring.findById(scope, id));
      if (!current) throw new NotFoundError('Recorrente');
      if (current.isCanceled) throw recurringCanceled();
      const schedule = current.reschedule(
        {
          ...(input.dayOfMonth !== undefined ? { dayOfMonth: input.dayOfMonth } : {}),
          ...(startsOn ? { startsOn } : {}),
        },
        today,
      );
      first = schedule.nextChargeOn;
      dayOfMonth = schedule.dayOfMonth;
    } else {
      dayOfMonth = input.dayOfMonth ?? Number.NaN;
      first = firstChargeForNew({ dayOfMonth, startsOn: startsOn ?? today, today });
    }
    return {
      firstOccurrenceOn: first,
      nextOccurrences: chargesFrom(first, dayOfMonth, PREVIEW_OCCURRENCES),
      generatesOnSave: !first.isAfter(today),
    };
  }
}
