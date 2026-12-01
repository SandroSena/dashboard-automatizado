import type { HouseholdSummaryDto } from '@repo/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Link2, LogOut } from 'lucide-react';
import { useId, useState } from 'react';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { CopyField } from '@/components/ui/copy-field';
import { FormAlert } from '@/components/ui/form-alert';
import { SectionBlock } from '@/components/ui/section-header';
import { toast } from '@/components/ui/toast';
import { errorMessage } from '@/lib/api-client';
import {
  civilDateOf,
  formatDateLong,
  formatDateShort,
  formatMoney,
  formatMonthAxis,
} from '@/lib/format';
import { byJoinOrder, findMember, memberName, memberOrder, paidByText } from '@/lib/members';
import { sessionKeys } from '@/lib/session';
import {
  createInvite,
  futureExpensesFrom,
  leaveHousehold,
  pendingBalanceFrom,
  type FutureExpenses,
  type PendingBalance,
} from '../api/household';
import { pendingSentence } from '../lib/balance';

/** Gerar link de convite: o link aparece **uma vez** (o servidor guarda só o hash). */
export function InvitePanel({
  householdId,
  prominent = false,
}: {
  householdId: string;
  prominent?: boolean;
}) {
  const invite = useMutation({ mutationFn: () => createInvite(householdId) });
  return (
    <div className="flex flex-col gap-3">
      {invite.data ? (
        <>
          <CopyField
            label="Link de convite"
            value={invite.data.url}
            hint={
              <>
                Envie para a outra pessoa. Vale até{' '}
                {formatDateLong(civilDateOf(new Date(invite.data.expiresAt)))} e só pode ser usado
                uma vez. Por segurança, ele não aparece de novo — se perder, gere outro.
              </>
            }
          />
        </>
      ) : (
        <>
          {prominent ? (
            <p className="max-w-prose text-body text-text-subtle">
              Gere um link e envie para quem vai dividir as despesas com você. Ao entrar, vocês veem
              só as despesas do casal — os lançamentos pessoais continuam de cada um.
            </p>
          ) : null}
          {invite.isError ? (
            <FormAlert tone="error" title="Não foi possível gerar o convite">
              {errorMessage(invite.error)}
            </FormAlert>
          ) : null}
          <Button
            variant={prominent ? 'primary' : 'secondary'}
            icon={<Link2 aria-hidden="true" />}
            loading={invite.isPending}
            onClick={() => {
              invite.mutate();
            }}
            className="self-start"
          >
            Gerar link de convite
          </Button>
        </>
      )}
    </div>
  );
}

const plural = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;

/**
 * Por que não dá para sair (409 `household_has_future_expenses`, ADR 0024), em linguagem
 * simples, com as compras pendentes e o atalho para abrir cada uma.
 */
export function FutureExpensesReason({
  future,
  members,
  onOpenPurchase,
}: {
  future: FutureExpenses;
  members: Parameters<typeof findMember>[0];
  onOpenPurchase: (p: FutureExpenses['purchases'][number]) => void;
}) {
  const hidden = future.purchaseCount - future.purchases.length;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-body-sm text-text">
        O casal tem {plural(future.expenseCount, 'despesa', 'despesas')} com data futura (parcelas,
        por exemplo), somando {formatMoney(future.totalCents)} até {formatDateLong(future.lastDate)}
        . Para sair, espere essas datas passarem ou exclua esses lançamentos.
      </p>
      <ul aria-label="Despesas futuras do casal" className="flex flex-col">
        {future.purchases.map((p) => {
          const payer = findMember(members, p.paidByUserId);
          const label = p.installmentGroupId ? 'Ver a compra inteira' : 'Abrir lançamento';
          return (
            <li
              key={p.installmentGroupId ?? p.transactionId}
              className="flex flex-col gap-1 py-2 hairline-b tablet:flex-row tablet:items-center tablet:gap-3"
            >
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="line-clamp-2 text-body wrap-break-word text-text desktop:line-clamp-1">
                  {p.description}
                </span>
                <span className="text-body-sm text-text-subtle">
                  {p.installmentGroupId
                    ? `${plural(p.count, 'parcela a vencer', 'parcelas a vencer')} · ${formatMoney(p.totalCents)} · até ${formatMonthAxis(p.lastDate)}`
                    : `${formatMoney(p.totalCents)} em ${formatDateShort(p.nextDate)}`}
                  {p.paidByUserId ? ` · ${paidByText(payer)}` : ''}
                </span>
              </span>
              <Button
                variant="secondary"
                size="sm"
                className="self-start"
                aria-label={`${label}: ${p.description}`}
                onClick={() => {
                  onOpenPurchase(p);
                }}
              >
                {label}
              </Button>
            </li>
          );
        })}
      </ul>
      {hidden > 0 ? (
        <p className="text-body-sm text-text-subtle">
          E mais {plural(hidden, 'compra', 'compras')}. Veja todas em Lançamentos, no casal.
        </p>
      ) : null}
    </div>
  );
}

export interface MembersPanelProps {
  household: HouseholdSummaryDto;
  /** Saldo pendente de quem está vendo (do saldo do casal): sair fica bloqueado (§16). */
  pendingBalance?: PendingBalance;
  /** Abre "Registrar acerto" já com o valor pendente. */
  onSettle: (pending: PendingBalance) => void;
  /** Abre a compra parcelada (ou o lançamento) que impede sair (Fase 6). */
  onOpenPurchase: (p: FutureExpenses['purchases'][number]) => void;
}

/** Membros (ex-membros rotulados), convite e "Sair do casal" (bloqueado com saldo pendente). */
export function MembersPanel({
  household,
  pendingBalance,
  onSettle,
  onOpenPurchase,
}: MembersPanelProps) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const reasonId = useId();
  const [confirming, setConfirming] = useState(false);
  const members = byJoinOrder(household.members);
  const active = members.filter((m) => !m.former);
  const leave = useMutation({
    mutationFn: () => leaveHousehold(household.id),
    onSuccess: async () => {
      setConfirming(false);
      await navigate({ to: '/', search: { escopo: 'pessoal' }, replace: true });
      queryClient.removeQueries({ queryKey: ['household', household.id] });
      await queryClient.invalidateQueries({ queryKey: sessionKeys.me });
      toast({ tone: 'success', title: 'Você saiu do casal', description: household.name });
    },
  });
  // Despesas futuras do casal (409, ADR 0024): vêm antes do saldo — acertar não resolveria.
  const future = futureExpensesFrom(leave.error);
  // Saldo pendente: o da tela (antes de tentar) ou o do 409 (se mudou entre a tela e o clique).
  const pending = future ? undefined : (pendingBalanceFrom(leave.error) ?? pendingBalance);
  const blocked = pendingBalance !== undefined;
  const counterpart = pending
    ? members.find((m) => m.userId === pending.counterpartUserId)
    : undefined;
  const pendingText = pending
    ? pendingSentence(pending.direction, formatMoney(pending.amountCents), memberName(counterpart))
    : '';
  const settleLabel = pending ? `Registrar acerto de ${formatMoney(pending.amountCents)}` : '';

  return (
    <SectionBlock title="Membros" subtitle={household.name}>
      <ul className="flex flex-col">
        {members.map((m) => (
          // Celular: o selo desce para baixo do texto e o avatar fica no topo — ao lado, ele
          // espremia a data em duas linhas (auditoria B12).
          <li key={m.userId} className="flex items-start gap-3 py-2 hairline-b tablet:items-center">
            <Avatar
              displayName={m.displayName}
              member={memberOrder(m)}
              src={m.avatarUrl}
              size="sm"
            />
            <span className="flex min-w-0 flex-1 flex-col gap-1 tablet:flex-row tablet:items-center tablet:gap-3">
              <span className="min-w-0 flex-1">
                <span className="block text-body wrap-break-word text-text">
                  {m.isCurrentUser ? `Você (${m.displayName})` : m.displayName}
                </span>
                <span className="text-body-sm text-text-subtle">
                  {m.former && m.leftAt
                    ? `Saiu em ${formatDateLong(civilDateOf(new Date(m.leftAt)))}`
                    : `Desde ${formatDateLong(civilDateOf(new Date(m.joinedAt)))}`}
                </span>
              </span>
              {m.former ? (
                <Badge className="self-start tablet:self-auto">ex-membro</Badge>
              ) : m.role === 'owner' ? (
                <Badge tone="accent" className="self-start tablet:self-auto">
                  criou o casal
                </Badge>
              ) : null}
            </span>
          </li>
        ))}
      </ul>

      {active.length < 2 ? (
        <p className="text-body-sm text-text-subtle">
          Só você no casal por enquanto: o link de convite fica logo abaixo do topo desta página.
        </p>
      ) : null}

      <div className="flex flex-col items-start gap-2 pt-2">
        <Button
          variant="ghost"
          icon={<LogOut aria-hidden="true" />}
          className="text-negative"
          aria-disabled={blocked || undefined}
          aria-describedby={blocked ? reasonId : undefined}
          onClick={() => {
            if (blocked) return;
            leave.reset();
            setConfirming(true);
          }}
        >
          Sair do casal
        </Button>
        {future && !confirming ? (
          <FormAlert tone="warning" title="Ainda não dá para sair do casal" className="w-full">
            <FutureExpensesReason
              future={future}
              members={members}
              onOpenPurchase={onOpenPurchase}
            />
          </FormAlert>
        ) : null}
        {pendingBalance && !future ? (
          <>
            <p id={reasonId} className="text-body-sm text-text-subtle">
              Para sair, o saldo precisa estar zerado. {pendingText}.
            </p>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                onSettle(pendingBalance);
              }}
            >
              {settleLabel}
            </Button>
          </>
        ) : null}
      </div>

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Sair do casal?"
        description={
          future ? (
            <>Quem sai perde o acesso ao espaço do casal. Antes, veja o que falta resolver.</>
          ) : (
            <>
              Você perde o acesso ao espaço do casal. O histórico de despesas e acertos continua
              para quem ficou, com você como ex-membro. Para voltar, só com um convite novo.
            </>
          )
        }
        // Com saldo pendente (409), a ação principal passa a ser registrar o acerto; com
        // despesas futuras, não há o que fazer agora além de entender o motivo.
        confirmLabel={future ? 'Entendi' : pending ? settleLabel : 'Sair do casal'}
        hideCancel={future !== undefined}
        tone={future || pending ? 'primary' : 'danger'}
        loading={leave.isPending}
        onConfirm={() => {
          if (future) {
            setConfirming(false);
            return;
          }
          if (pending) {
            setConfirming(false);
            onSettle(pending);
            return;
          }
          leave.mutate();
        }}
        error={
          leave.isError && !pendingBalanceFrom(leave.error) && !future
            ? errorMessage(leave.error)
            : undefined
        }
      >
        {future ? (
          <FormAlert tone="warning" title="Ainda não dá para sair do casal">
            <FutureExpensesReason
              future={future}
              members={members}
              onOpenPurchase={(p) => {
                setConfirming(false);
                onOpenPurchase(p);
              }}
            />
          </FormAlert>
        ) : null}
        {pending ? (
          <FormAlert tone="warning" title="Antes, acertem as contas">
            {pendingText}. Só dá para sair com o saldo zerado.
          </FormAlert>
        ) : null}
      </ConfirmDialog>
    </SectionBlock>
  );
}
