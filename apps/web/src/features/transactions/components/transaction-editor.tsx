import type { MeResponse, TransactionDto } from '@repo/shared';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Layers, Repeat, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { ChoiceGroup } from '@/components/ui/choice-group';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormAlert } from '@/components/ui/form-alert';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { SkeletonLines } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toast';
import { installmentPurchaseQueryOptions } from '@/lib/api/installments';
import { recurringQueryOptions } from '@/lib/api/recurring';
import type { DeleteScope } from '@/lib/api/transactions';
import { civilDateOf, formatDateNumeric, formatDateShort, formatMoney } from '@/lib/format';
import { useDeleteTransaction, useUpdateTransaction } from '../api/mutations';
import { TransactionForm } from './transaction-form';

export interface DeleteTransactionDialogProps {
  target: TransactionDto | null;
  onOpenChange: (open: boolean) => void;
  /** Depois de confirmar (a lista já atualizou de forma otimista). */
  onDeleted?: () => void;
}

/**
 * Confirmação de exclusão. Parcelado: escolhe "só esta" ou "esta e as próximas" — a série é
 * do servidor; aqui só mostramos o número da parcela que veio no lançamento.
 */
export function DeleteTransactionDialog({
  target,
  onOpenChange,
  onDeleted,
}: DeleteTransactionDialogProps) {
  const remove = useDeleteTransaction();
  const [scope, setScope] = useState<DeleteScope>('this');
  const inst = target?.installment;
  // Gerado por um recorrente: avisa que o recorrente continua (a próxima data vem da API).
  const recurring = useQuery({
    ...recurringQueryOptions(target?.recurringId ?? ''),
    enabled: Boolean(target?.recurringId),
  });
  const rec = target?.recurringId ? recurring.data : undefined;

  return (
    <ConfirmDialog
      open={target !== null}
      onOpenChange={(open) => {
        if (!open) setScope('this');
        onOpenChange(open);
      }}
      title={inst ? 'Excluir parcela?' : 'Excluir lançamento?'}
      description={
        target?.recurringId ? (
          <>
            Só o {target.description} de {formatDateNumeric(target.occurredOn, true)} sai da lista.
            {rec?.status === 'active' ? (
              rec.nextOccurrenceOn ? (
                <>
                  {' '}
                  O recorrente continua: o próximo será em{' '}
                  <strong className="text-text">
                    {formatDateNumeric(rec.nextOccurrenceOn, true)}
                  </strong>
                  .
                </>
              ) : (
                ' O recorrente continua.'
              )
            ) : null}
          </>
        ) : target ? (
          <>
            {target.description} · {formatDateShort(target.occurredOn)} ·{' '}
            {formatMoney(target.amountCents)}. Isso não pode ser desfeito.
          </>
        ) : null
      }
      {...(target?.recurringId ? { cancelLabel: 'Manter' } : {})}
      confirmLabel={scope === 'following' ? 'Excluir parcelas' : 'Excluir'}
      onConfirm={() => {
        if (!target) return;
        remove.mutate({ target, scope });
        toast({
          title: scope === 'following' ? 'Parcelas excluídas' : 'Lançamento excluído',
          description: target.description,
        });
        setScope('this');
        onDeleted?.();
      }}
    >
      {inst ? (
        <ChoiceGroup
          legend={`Esta é a parcela ${String(inst.number)} de ${String(inst.total)}`}
          variant="cards"
          options={[
            { value: 'this', label: 'Só esta parcela' },
            {
              value: 'following',
              label: 'Esta e as próximas',
              hint:
                inst.number === inst.total
                  ? 'É a última parcela.'
                  : `Parcelas ${String(inst.number)} a ${String(inst.total)}.`,
            },
          ]}
          value={scope}
          onValueChange={setScope}
        />
      ) : null}
    </ConfirmDialog>
  );
}

/**
 * Resumo da compra no editor de uma parcela (Fase 6, opção B): "Parcela 3 de 10 de uma compra
 * de R$ 3.129,00" + "Ver a compra inteira". Onde as alterações valem é escolhido logo abaixo,
 * no formulário (só esta / esta e as próximas / todas).
 */
export function InstallmentSummary({
  transaction,
  onOpenPurchase,
}: {
  transaction: TransactionDto;
  onOpenPurchase: () => void;
}) {
  const inst = transaction.installment;
  const purchase = useQuery({
    ...installmentPurchaseQueryOptions(inst?.groupId ?? ''),
    enabled: Boolean(inst),
  });
  if (!inst) return null;
  return (
    <div className="flex flex-col gap-3 rounded-control border border-border p-3 tablet:flex-row tablet:items-center">
      <Layers
        aria-hidden="true"
        className="hidden size-(--size-icon-md) shrink-0 text-text-subtle tablet:block"
      />
      <p className="min-w-0 flex-1 text-body-sm text-text-subtle">
        <span className="font-semibold text-text">
          Parcela {inst.number} de {inst.total}
          {purchase.data ? <> de uma compra de {formatMoney(purchase.data.totalCents)}</> : null}
        </span>
      </p>
      <Button
        variant="secondary"
        size="sm"
        onClick={onOpenPurchase}
        className="self-start tablet:self-auto"
      >
        Ver a compra inteira
      </Button>
    </div>
  );
}

/**
 * Lançamento gerado por um recorrente (opção M1): "Gerado pelo recorrente Netflix (todo dia
 * 12). Mudar aqui altera só este mês…" + "Editar o recorrente". Cancelado: só a frase.
 */
export function RecurringSummary({
  transaction,
  onEditRecurring,
}: {
  transaction: TransactionDto;
  onEditRecurring: (id: string) => void;
}) {
  const id = transaction.recurringId;
  const recurring = useQuery({ ...recurringQueryOptions(id ?? ''), enabled: Boolean(id) });
  if (!id) return null;
  const r = recurring.data;
  const canceled = r?.status === 'canceled';
  return (
    <div
      data-recurring-summary=""
      className="flex flex-col gap-3 rounded-control border border-border p-3 tablet:flex-row tablet:items-center"
    >
      <Repeat
        aria-hidden="true"
        className="hidden size-(--size-icon-md) shrink-0 text-text-subtle tablet:block"
      />
      <p className="min-w-0 flex-1 text-body-sm text-text-subtle">
        {r ? (
          <>
            <span className="font-semibold text-text">
              Gerado pelo recorrente {r.description}
              {canceled
                ? r.canceledAt
                  ? `, cancelado em ${formatDateNumeric(r.canceledAt.slice(0, 10), true)}`
                  : ', cancelado'
                : ` (todo dia ${String(r.dayOfMonth)})`}
              .
            </span>{' '}
            {canceled
              ? 'Mudar aqui altera só este lançamento.'
              : 'Mudar aqui altera só este mês. Para mudar os próximos, edite o recorrente.'}
          </>
        ) : (
          <>
            <span className="font-semibold text-text">Gerado por um recorrente.</span> Mudar aqui
            altera só este lançamento.
          </>
        )}
      </p>
      {r && !canceled ? (
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            onEditRecurring(r.id);
          }}
          className="self-start tablet:self-auto"
        >
          Editar o recorrente
        </Button>
      ) : null}
    </div>
  );
}

export interface TransactionEditorProps {
  me: MeResponse;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Lançamento a editar; `undefined` enquanto carrega. */
  transaction: TransactionDto | undefined;
  status: 'pending' | 'error' | 'success';
  errorText?: string;
  onRetry?: () => void;
  layout?: 'auto' | 'dialog' | 'sheet';
  /** Parcela: abre o painel "Compra parcelada" (Fase 6). */
  onOpenPurchase?: (transaction: TransactionDto) => void;
  /** Acima do título: volta ao painel de onde se veio ("← Previsto do mês"). */
  back?: ReactNode;
}

/** Editar (e excluir) um lançamento — aberto pela lista ou por um resultado da busca. */
export function TransactionEditor({
  me,
  open,
  onOpenChange,
  transaction,
  status,
  errorText,
  onRetry,
  layout,
  onOpenPurchase,
  back,
}: TransactionEditorProps) {
  const update = useUpdateTransaction();
  const [deleting, setDeleting] = useState<TransactionDto | null>(null);
  const navigate = useNavigate();

  return (
    <>
      <ResponsiveDialog
        open={open && deleting === null}
        onOpenChange={onOpenChange}
        title="Editar lançamento"
        back={back}
        layout={layout}
        size="lg"
      >
        {status === 'pending' ? (
          <SkeletonLines lines={6} label="Carregando lançamento" />
        ) : status === 'error' || !transaction ? (
          <div className="flex flex-col items-start gap-3">
            <FormAlert tone="error" title="Não foi possível abrir o lançamento">
              {errorText ?? 'Ele pode ter sido excluído.'}
            </FormAlert>
            {onRetry ? (
              <Button variant="secondary" onClick={onRetry}>
                Tentar de novo
              </Button>
            ) : null}
          </div>
        ) : (
          <TransactionForm
            key={transaction.id}
            me={me}
            today={civilDateOf(new Date())}
            initial={transaction}
            {...(transaction.recurringId
              ? {
                  topNote: (
                    <RecurringSummary
                      transaction={transaction}
                      onEditRecurring={(id) => {
                        // Fecha o editor (sai o `lancamento` da URL) e abre o editar do recorrente.
                        void navigate({
                          to: '/lancamentos/recorrentes',
                          search: {
                            recorrente: id,
                            escopo: transaction.context === 'household' ? 'casal' : 'pessoal',
                          },
                        });
                      }}
                    />
                  ),
                }
              : {})}
            {...(onOpenPurchase && transaction.installment
              ? {
                  installmentNote: (
                    <InstallmentSummary
                      transaction={transaction}
                      onOpenPurchase={() => {
                        onOpenPurchase(transaction);
                      }}
                    />
                  ),
                }
              : {})}
            onCancel={() => {
              onOpenChange(false);
            }}
            onSubmit={async (submit) => {
              if (submit.kind !== 'update') return;
              const { updatedCount } = await update.mutateAsync({
                id: submit.id,
                body: submit.body,
                previous: transaction,
              });
              onOpenChange(false);
              toast({
                tone: 'success',
                title:
                  updatedCount > 1
                    ? `${String(updatedCount)} parcelas atualizadas`
                    : 'Lançamento atualizado',
              });
            }}
            extraActions={
              <Button
                variant="ghost"
                size="lg"
                icon={<Trash2 aria-hidden="true" />}
                className="w-full text-negative tablet:w-auto"
                onClick={() => {
                  setDeleting(transaction);
                }}
              >
                Excluir
              </Button>
            }
          />
        )}
      </ResponsiveDialog>
      <DeleteTransactionDialog
        target={deleting}
        onOpenChange={(o) => {
          if (!o) setDeleting(null);
        }}
        onDeleted={() => {
          setDeleting(null);
          onOpenChange(false);
        }}
      />
    </>
  );
}
