import type { HouseholdMemberDto, MeResponse, RecurringDto } from '@repo/shared';
import { Link } from '@tanstack/react-router';
import { RotateCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormAlert } from '@/components/ui/form-alert';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { SkeletonLines } from '@/components/ui/skeleton';
import { textLinkClass } from '@/components/ui/text-link';
import { formatDateNumeric, formatMoney } from '@/lib/format';
import { BANK_LABEL, PAYMENT_METHOD_LABEL } from '@/lib/labels';
import { findMember, memberName } from '@/lib/members';
import { everyDayText, generatedText } from '@/lib/recurring-text';
import type { RecurringDraft } from '@/stores/recurring-draft-store';
import { RecurringForm, type RecurringSubmit } from './recurring-form';

/** Lista de lançamentos filtrada pelos gerados por este recorrente (`?recorrente=`). */
export function launchesSearchOf(r: RecurringDto) {
  return {
    recorrente: r.id,
    escopo: r.context === 'household' ? ('casal' as const) : ('pessoal' as const),
  };
}

/**
 * "Desde 12/03/2026 · 9 lançamentos feitos · Ver lançamentos"; ainda não começou:
 * "Começa em 05/01/2027 · nenhum lançamento feito ainda".
 */
function Header({ r, today }: { r: RecurringDto; today: string }) {
  return (
    <span className="tabular-nums">
      {r.startsOn > today ? 'Começa em' : 'Desde'} {formatDateNumeric(r.startsOn, true)} ·{' '}
      {generatedText(r.generatedCount)}
      {r.generatedCount > 0 ? (
        <>
          {' · '}
          <Link to="/lancamentos" search={launchesSearchOf(r)} className={textLinkClass}>
            Ver lançamentos
          </Link>
        </>
      ) : null}
    </span>
  );
}

/** Recorrente cancelado: só leitura. */
function CanceledSummary({
  r,
  members,
  onClose,
}: {
  r: RecurringDto;
  members: readonly HouseholdMemberDto[];
  onClose: () => void;
}) {
  const rows: [string, ReactNode][] = [
    ...(r.context === 'personal'
      ? [['Tipo', r.type === 'income' ? 'Receita' : 'Despesa'] as [string, ReactNode]]
      : []),
    ['Valor por mês', formatMoney(r.amountCents)],
    ['Categoria', r.category.name],
    [
      'Forma de pagamento',
      r.paymentMethod ? PAYMENT_METHOD_LABEL[r.paymentMethod] : 'Não informada',
    ],
    r.context === 'household'
      ? ['Quem pagava', memberName(findMember(members, r.paidByUserId))]
      : ['Banco', r.bank ? BANK_LABEL[r.bank] : '—'],
    [r.type === 'income' ? 'Dia do recebimento' : 'Dia da cobrança', everyDayText(r.dayOfMonth)],
    ['Cancelado em', r.canceledAt ? formatDateNumeric(r.canceledAt.slice(0, 10), true) : '—'],
  ];
  return (
    <div className="flex flex-col gap-4">
      <FormAlert tone="info" title="Este recorrente foi cancelado">
        Não gera mais lançamentos. Os já feitos continuam na lista e podem ser editados um a um.
        Para voltar a lançar, crie outro.
      </FormAlert>
      <dl className="grid gap-x-6 gap-y-3 tablet:grid-cols-2">
        {rows.map(([label, value]) => (
          <div key={label} className="flex flex-col gap-0.5">
            <dt className="text-label text-text-subtle">{label}</dt>
            <dd className="text-body text-text tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="flex justify-end pt-2">
        <Button variant="secondary" size="lg" onClick={onClose}>
          Fechar
        </Button>
      </div>
    </div>
  );
}

export interface RecurringDialogProps {
  me: MeResponse;
  today: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** `create` = "Novo recorrente"; `edit` = um existente (carregando enquanto `recurring` falta). */
  mode: 'create' | 'edit';
  recurring?: RecurringDto | undefined;
  status?: 'pending' | 'error' | 'success';
  errorText?: string | undefined;
  onRetry?: () => void;
  defaultScope: 'personal' | 'couple';
  draft?: RecurringDraft | null;
  onSubmit: (submit: RecurringSubmit) => Promise<void>;
  onCancelRecurring: (r: RecurringDto) => void;
  /** Acima do título: volta ao painel de onde se veio ("← Previsto do mês"). */
  back?: ReactNode;
}

/** Diálogo (folha no celular) de criar, editar ou ver um recorrente cancelado. */
export function RecurringDialog({
  me,
  today,
  open,
  onOpenChange,
  mode,
  recurring,
  status = 'success',
  errorText,
  onRetry,
  defaultScope,
  draft,
  onSubmit,
  onCancelRecurring,
  back,
}: RecurringDialogProps) {
  const close = () => {
    onOpenChange(false);
  };
  const canceled = recurring?.status === 'canceled';
  const title =
    mode === 'create' ? 'Novo recorrente' : canceled ? 'Recorrente cancelado' : 'Editar recorrente';
  const members = me.households[0]?.members ?? [];
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      back={back}
      description={
        mode === 'create' ? (
          'Um valor fixo que o app lança sozinho todo mês, no dia certo.'
        ) : recurring ? (
          <Header r={recurring} today={today} />
        ) : undefined
      }
      size="lg"
    >
      {mode === 'create' ? (
        <RecurringForm
          me={me}
          today={today}
          defaultScope={defaultScope}
          draft={draft ?? null}
          onSubmit={onSubmit}
          onClose={close}
        />
      ) : status === 'pending' ? (
        <SkeletonLines lines={6} label="Carregando recorrente" />
      ) : status === 'error' || !recurring ? (
        <div className="flex flex-col items-start gap-3">
          <FormAlert tone="error" title="Não foi possível abrir o recorrente">
            {errorText ?? 'Ele pode não estar mais disponível.'}
          </FormAlert>
          {onRetry ? (
            <Button variant="secondary" icon={<RotateCw aria-hidden="true" />} onClick={onRetry}>
              Tentar de novo
            </Button>
          ) : null}
        </div>
      ) : canceled ? (
        <CanceledSummary r={recurring} members={members} onClose={close} />
      ) : (
        <RecurringForm
          key={recurring.id}
          me={me}
          today={today}
          initial={recurring}
          defaultScope={defaultScope}
          onSubmit={onSubmit}
          onClose={close}
          onCancelRecurring={() => {
            onCancelRecurring(recurring);
          }}
        />
      )}
    </ResponsiveDialog>
  );
}

/**
 * "Cancelar o recorrente Netflix?" — diz a partir de quando para e o que fica. Botões sem a
 * palavra solta "Cancelar": "Manter recorrente" (foco inicial, o seguro) e "Cancelar recorrente".
 */
export function CancelRecurringDialog({
  target,
  onOpenChange,
  onConfirm,
}: {
  target: RecurringDto | null;
  onOpenChange: (open: boolean) => void;
  onConfirm: (r: RecurringDto) => void;
}) {
  const next = target?.nextOccurrenceOn;
  const where = target?.context === 'household' ? 'na lista do casal' : 'na sua lista';
  const count = target?.generatedCount ?? 0;
  return (
    <ConfirmDialog
      open={target !== null}
      onOpenChange={onOpenChange}
      title={`Cancelar o recorrente ${target?.description ?? ''}?`}
      description={
        <>
          Nenhum lançamento novo será criado
          {next ? (
            <>
              {' '}
              a partir de <strong className="text-text">{formatDateNumeric(next, true)}</strong>
            </>
          ) : null}
          .{' '}
          {count === 0
            ? 'Nenhum lançamento foi feito por ele ainda.'
            : count === 1
              ? `O 1 já feito continua ${where} e pode ser editado.`
              : `Os ${String(count)} já feitos continuam ${where} e podem ser editados um a um.`}
        </>
      }
      cancelLabel="Manter recorrente"
      confirmLabel="Cancelar recorrente"
      onConfirm={() => {
        if (target) onConfirm(target);
      }}
    />
  );
}
