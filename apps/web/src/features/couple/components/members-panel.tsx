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
import { civilDateOf, formatDateLong, formatMoney } from '@/lib/format';
import { byJoinOrder, memberName, memberOrder } from '@/lib/members';
import { sessionKeys } from '@/lib/session';
import {
  createInvite,
  leaveHousehold,
  pendingBalanceFrom,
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

export interface MembersPanelProps {
  household: HouseholdSummaryDto;
  /** Saldo pendente de quem está vendo (do saldo do casal): sair fica bloqueado (§16). */
  pendingBalance?: PendingBalance;
  /** Abre "Registrar acerto" já com o valor pendente. */
  onSettle: (pending: PendingBalance) => void;
}

/** Membros (ex-membros rotulados), convite e "Sair do casal" (bloqueado com saldo pendente). */
export function MembersPanel({ household, pendingBalance, onSettle }: MembersPanelProps) {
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
  // Saldo pendente: o da tela (antes de tentar) ou o do 409 (se mudou entre a tela e o clique).
  const pending = pendingBalanceFrom(leave.error) ?? pendingBalance;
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
          <li key={m.userId} className="flex items-center gap-3 py-2 hairline-b">
            <Avatar displayName={m.displayName} member={memberOrder(m)} size="sm" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-body text-text">
                {m.isCurrentUser ? `Você (${m.displayName})` : m.displayName}
              </span>
              <span className="text-body-sm text-text-subtle">
                {m.former && m.leftAt
                  ? `Saiu em ${formatDateLong(civilDateOf(new Date(m.leftAt)))}`
                  : `Desde ${formatDateLong(civilDateOf(new Date(m.joinedAt)))}`}
              </span>
            </span>
            {m.former ? (
              <Badge>ex-membro</Badge>
            ) : m.role === 'owner' ? (
              <Badge tone="accent">criou o casal</Badge>
            ) : null}
          </li>
        ))}
      </ul>

      {active.length < 2 ? (
        <p className="text-body-sm text-text-subtle">
          Só você no casal por enquanto: o link de convite fica no topo desta página.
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
        {pendingBalance ? (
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
          <>
            Você perde o acesso ao espaço do casal. O histórico de despesas e acertos continua para
            quem ficou, com você como ex-membro. Para voltar, só com um convite novo.
          </>
        }
        // Com saldo pendente (409), a ação principal passa a ser registrar o acerto.
        confirmLabel={pending ? settleLabel : 'Sair do casal'}
        tone={pending ? 'primary' : 'danger'}
        loading={leave.isPending}
        onConfirm={() => {
          if (pending) {
            setConfirming(false);
            onSettle(pending);
            return;
          }
          leave.mutate();
        }}
        error={
          leave.isError && !pendingBalanceFrom(leave.error) ? errorMessage(leave.error) : undefined
        }
      >
        {pending ? (
          <FormAlert tone="warning" title="Antes, acertem as contas">
            {pendingText}. Só dá para sair com o saldo zerado.
          </FormAlert>
        ) : null}
      </ConfirmDialog>
    </SectionBlock>
  );
}
