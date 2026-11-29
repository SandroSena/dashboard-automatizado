import type { MeResponse, TransactionDto } from '@repo/shared';
import { useQuery } from '@tanstack/react-query';
import { Layers, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ChoiceGroup } from '@/components/ui/choice-group';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormAlert } from '@/components/ui/form-alert';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { SkeletonLines } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toast';
import { installmentPurchaseQueryOptions } from '@/lib/api/installments';
import type { DeleteScope } from '@/lib/api/transactions';
import { civilDateOf, formatDateShort, formatMoney } from '@/lib/format';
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

  return (
    <ConfirmDialog
      open={target !== null}
      onOpenChange={(open) => {
        if (!open) setScope('this');
        onOpenChange(open);
      }}
      title={inst ? 'Excluir parcela?' : 'Excluir lançamento?'}
      description={
        target ? (
          <>
            {target.description} · {formatDateShort(target.occurredOn)} ·{' '}
            {formatMoney(target.amountCents)}. Isso não pode ser desfeito.
          </>
        ) : null
      }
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
}: TransactionEditorProps) {
  const update = useUpdateTransaction();
  const [deleting, setDeleting] = useState<TransactionDto | null>(null);

  return (
    <>
      <ResponsiveDialog
        open={open && deleting === null}
        onOpenChange={onOpenChange}
        title="Editar lançamento"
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
