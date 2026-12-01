import type { HouseholdBalanceDto, SpendingByMemberDto } from '@repo/shared';
import type { UseQueryResult } from '@tanstack/react-query';
import { ArrowLeftRight, Lock } from 'lucide-react';
import { useId } from 'react';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { LoadError } from '@/components/ui/load-error';
import { heroFontSize, MoneyFigure } from '@/components/ui/money-figure';
import { MoneyText } from '@/components/ui/money-text';
import { Skeleton, LoadingStatus } from '@/components/ui/skeleton';
import { civilDateOf, formatDateShort, formatMoney, formatPercent } from '@/lib/format';
import { enter } from '@/lib/motion';
import {
  byJoinOrder,
  memberDotClass,
  memberName,
  memberOrder,
  memberShortName,
} from '@/lib/members';
import { cn } from '@/lib/utils';
import { balanceSentence } from '../lib/balance';

/**
 * Número principal do topo do casal (redesenho premium, Fase 3 — protótipo `casalHTML`): quem
 * deve a quem, **do ponto de vista de quem vê** ("Laura deve para você" / "Você deve para
 * Laura", com o avatar na cor fixa da outra pessoa) e o valor do acerto grande, com "R$" e
 * centavos menores (`MoneyFigure`). O valor fica na cor do texto, em negrito — nunca na cor de
 * destaque (tokens.md: o destaque podia parecer a cor de um membro). Tudo vem da API
 * (`households/:id/balance`); a frase só é montada aqui. O leitor de tela ouve a frase inteira
 * uma vez ("Laura deve R$ 378,65 para você"); as partes visuais ficam escondidas dele.
 */
export function BalanceFigure({
  balance,
  alone,
  avatarUrlOf,
}: {
  balance: UseQueryResult<HouseholdBalanceDto>;
  /** Foto de cada membro (vem de `me.households[].members`; o saldo não a traz). */
  avatarUrlOf?: (userId: string) => string | null;
  /** O casal só tem quem vê (ninguém entrou ainda ou a outra pessoa saiu). */
  alone: boolean;
}) {
  const b = balance.data;
  if (balance.isPending) {
    return (
      <LoadingStatus label="Carregando o saldo do acerto…" className="mb-5 flex flex-col gap-3">
        <Skeleton className="h-4 w-44" />
        <Skeleton className="h-16 w-full max-w-sm" />
      </LoadingStatus>
    );
  }
  if (balance.isError || !b) {
    return (
      <LoadError
        className="mb-2"
        message="Não foi possível carregar o saldo do acerto."
        onRetry={() => void balance.refetch()}
      />
    );
  }
  const sentence = balanceSentence(b, formatMoney);
  const owed = sentence.kind === 'owed';
  const amountCents = owed ? (sentence.amountCents ?? 0) : 0;
  // O avatar é o da outra pessoa (quem deve a você, ou a quem você deve).
  const other = owed
    ? b.members.find(
        (m) => !m.isCurrentUser && (m.userId === b.debtorUserId || m.userId === b.creditorUserId),
      )
    : undefined;
  const label = owed
    ? `${sentence.before} ${sentence.after}`
    : alone
      ? 'Nada a acertar por enquanto'
      : 'Vocês estão quites';
  return (
    <>
      <p data-testid="balance-sentence" className="sr-only">
        {owed ? sentence.text : label}
      </p>
      <p
        aria-hidden="true"
        className="mb-1.5 flex items-center gap-2 text-body text-text-subtle"
        {...enter('fade', 60)}
      >
        {other ? (
          <Avatar
            displayName={other.displayName}
            member={memberOrder(other)}
            src={avatarUrlOf?.(other.userId)}
            size="sm"
          />
        ) : null}
        {label}
      </p>
      <strong
        aria-hidden="true"
        data-testid="balance-amount"
        className="mb-5 block font-semibold text-hero text-text"
        {...enter('figure', 60)}
        // Valor de milhão não corta no 360 (o `@container` é a coluna do número, no OverviewHero).
        style={{ ...enter('figure', 60).style, fontSize: heroFontSize(amountCents) }}
      >
        <MoneyFigure cents={amountCents} variant="hero" />
      </strong>
    </>
  );
}

/** Frase de apoio do acerto: desde quando conta e a regra do 50/50 (o cálculo é da API). */
export function balanceLede(
  balance: HouseholdBalanceDto | undefined,
  today: string,
  otherMonth: boolean,
  alone: boolean,
) {
  if (alone) {
    return 'O casal ainda tem só você. Convide quem vai dividir as despesas: o convite está logo abaixo.';
  }
  const start = balance?.since
    ? `desde ${formatDateShort(civilDateOf(new Date(balance.since)))}`
    : 'desde o início';
  return (
    <>
      Saldo acumulado {start} até hoje ({formatDateShort(today)}), já descontados os acertos.
      Despesas do casal são divididas <strong className="font-semibold">50/50</strong>;{' '}
      {otherMonth
        ? 'o saldo não muda com o mês escolhido.'
        : 'parcelas futuras entram no dia de cada uma.'}
    </>
  );
}

/**
 * "Quem pagou" no período (à direita do topo): o total do casal e uma barra dividida pelas cores
 * fixas dos membros (`member-a`/`member-b`), com a marca da metade e, embaixo, nome, valor e a
 * fração de cada um — tudo de `spending-by-member` (nada calculado aqui). Nunca só cor: cada
 * parte tem nome e valor. Fecha com a nota de privacidade.
 */
export function WhoPaid({
  spending,
  periodLabel,
}: {
  spending: UseQueryResult<SpendingByMemberDto>;
  /** "novembro" · "set/26 a nov/26". */
  periodLabel: string;
}) {
  const titleId = useId();
  const data = spending.data;
  const members = data ? byJoinOrder(data.members).filter((m) => !m.former || m.paidCents > 0) : [];
  const empty = data?.count === 0;
  return (
    <section aria-labelledby={titleId} className="flex min-w-0 flex-col">
      <div className="mb-8 flex flex-col gap-1.5 tablet:flex-row tablet:items-baseline tablet:justify-between tablet:gap-3">
        <h2 id={titleId} className="text-overline text-text-subtle uppercase">
          Quem pagou · {periodLabel}
        </h2>
        {data ? (
          <p className="text-kpi-sm text-text tabular-nums opsz-kpi">
            <MoneyFigure cents={data.totalCents} />
            <span className="ml-1 font-sans text-body-sm font-medium tracking-normal text-text-subtle">
              no total
            </span>
          </p>
        ) : null}
      </div>

      {spending.isPending ? (
        <LoadingStatus label="Carregando quem pagou…" className="flex flex-col gap-3">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </LoadingStatus>
      ) : spending.isError || !data ? (
        <LoadError
          message="Não foi possível carregar quem pagou."
          onRetry={() => void spending.refetch()}
        />
      ) : (
        <>
          <div aria-hidden="true" className="relative mt-2">
            <div
              className={cn(
                'flex h-9 gap-0.5 overflow-hidden rounded-xs',
                empty && 'hatch-subtle bg-transparent',
              )}
            >
              {empty
                ? null
                : members.map((m) => (
                    <span
                      key={m.userId}
                      data-member={memberOrder(m)}
                      className={cn('h-full', memberDotClass[memberOrder(m)])}
                      style={{ width: `${String(m.share * 100)}%` }}
                    />
                  ))}
            </div>
            {/* Marca da metade: a divisão do casal é sempre 50/50. */}
            <span className="absolute -inset-y-2 left-1/2 border-l-(length:--size-rule-width) border-dashed border-text">
              <span className="absolute bottom-full mb-1 -translate-x-1/2 text-label text-text-subtle">
                metade
              </span>
            </span>
          </div>
          {empty ? (
            <p className="mt-3 text-body-sm text-text-subtle">
              Nenhuma despesa do casal neste período ainda.
            </p>
          ) : (
            <ul className="mt-3 flex flex-wrap justify-between gap-x-6 gap-y-2">
              {members.map((m, i) => (
                <li
                  key={m.userId}
                  className={cn('flex min-w-0 flex-col gap-0.5', i > 0 && 'items-end text-right')}
                >
                  {/* Rótulo compacto: só o primeiro nome (auditoria M6); o completo no `title`.
                      Marcador alinhado à 1ª linha se ainda assim quebrar. */}
                  <span
                    className="inline-flex items-start gap-1.5 text-body-sm font-medium text-text"
                    title={memberName(m)}
                  >
                    <span aria-hidden="true" className="flex h-lh shrink-0 items-center">
                      <span className={cn('size-2 rounded-full', memberDotClass[memberOrder(m)])} />
                    </span>
                    {memberShortName(m)} pagou
                  </span>
                  <span className="text-body-sm text-text-subtle tabular-nums">
                    <MoneyText cents={m.paidCents} className="font-semibold text-text" /> ·{' '}
                    {formatPercent(m.share)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <p className="mt-5 flex items-start gap-2 hairline-t pt-3 text-body-sm text-text-subtle">
        <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        Aqui aparecem só as despesas do casal. Seus gastos pessoais continuam só seus.
      </p>
    </section>
  );
}

/**
 * O acerto numa linha (modo edição do painel do casal: o topo some e o saldo fica fixo, congelado,
 * no lugar dele). Mesma frase do topo, com o valor em negrito na cor do texto.
 */
export function BalanceLine({
  balance,
  canSettle,
  onSettle,
}: {
  balance: UseQueryResult<HouseholdBalanceDto>;
  canSettle: boolean;
  onSettle: () => void;
}) {
  const b = balance.data;
  if (!b) return null;
  const sentence = balanceSentence(b, formatMoney);
  return (
    <div className="flex flex-col gap-3 tablet:flex-row tablet:items-center tablet:justify-between">
      <p className="text-body text-text">
        {sentence.kind === 'settled' ? (
          sentence.text
        ) : (
          <>
            {sentence.before}{' '}
            <strong className="font-semibold text-text tabular-nums">
              {formatMoney(sentence.amountCents ?? 0)}
            </strong>{' '}
            {sentence.after}
          </>
        )}
      </p>
      {canSettle ? (
        <Button
          variant="secondary"
          size="sm"
          icon={<ArrowLeftRight aria-hidden="true" />}
          onClick={onSettle}
        >
          Registrar acerto
        </Button>
      ) : null}
    </div>
  );
}
