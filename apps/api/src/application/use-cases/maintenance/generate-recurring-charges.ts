import type { AccessScope } from '../../access-scope.js';
import type { ActiveUserDirectory, UnitOfWork } from '../../ports/repositories.js';
import type { Clock, IdGenerator, JobLogger } from '../../ports/system.js';
import { todayIn } from '../../support.js';
import { chargeDue } from '../recurring/recurring-view.js';

export interface RecurringChargesReport {
  readonly users: number;
  /** Recorrentes que tinham cobrança vencida (processados com sucesso). */
  readonly recurring: number;
  /** Lançamentos gerados. */
  readonly generated: number;
  /** Usuários/recorrentes que falharam (a execução sobe erro no fim, para aparecer no painel). */
  readonly failures: number;
  readonly durationMs: number;
}

/**
 * Rotina diária dos gastos recorrentes (ADR 0027), na mesma função agendada da limpeza
 * (`api/cleanup`, 06:00 São Paulo) e no `pnpm db:cleanup`. Para cada usuário ativo, no **scope
 * dele** (RLS valendo): lista os recorrentes que ele criou com cobrança vencida até hoje e, um a
 * um, numa transação própria, trava o registro, gera tudo o que venceu desde o cursor (catch-up
 * se a rotina falhou dias/meses) e avança o cursor. Rodar 2× ou em paralelo não duplica; uma
 * falha isolada não impede os demais.
 *
 * Exceção consciente à regra "todo caso de uso recebe `AccessScope`" (como `CleanupExpiredData`):
 * tarefa de sistema, sem entrada do cliente; o scope de cada usuário vem do banco. Log só com
 * contagens e duração.
 */
export class GenerateRecurringCharges {
  constructor(
    private readonly users: ActiveUserDirectory,
    private readonly resolveScope: (userId: string) => Promise<AccessScope>,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly log: JobLogger,
  ) {}

  async execute(): Promise<RecurringChargesReport> {
    const started = this.clock.now();
    const today = todayIn(this.clock);
    const userIds = await this.users.listActiveUserIds();
    let recurring = 0;
    let generated = 0;
    let failures = 0;
    for (const userId of userIds) {
      let scope: AccessScope;
      let dueIds: string[];
      try {
        scope = await this.resolveScope(userId);
        const s = scope;
        dueIds = await this.uow.run(s, (repos) => repos.recurring.listDueIds(s, today));
      } catch {
        failures += 1;
        continue;
      }
      for (const id of dueIds) {
        try {
          const n = await this.uow.run(scope, async (repos) => {
            const locked = await repos.recurring.lockById(scope, id);
            if (!locked) return 0;
            return (await chargeDue(repos, scope, locked, today, this.ids)).generated.length;
          });
          recurring += 1;
          generated += n;
        } catch {
          failures += 1;
        }
      }
    }
    const durationMs = Math.max(0, this.clock.now().getTime() - started.getTime());
    const report = { users: userIds.length, recurring, generated, failures, durationMs };
    this.log.info('recurring-charges', report);
    if (failures > 0) {
      throw new Error(`Recorrentes: ${String(failures)} falha(s) na geração diária`);
    }
    return report;
  }
}
