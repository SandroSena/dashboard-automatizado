import type { MeResponse, RecurringDto } from '@repo/shared';
import { useQuery } from '@tanstack/react-query';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { recurringQueryOptions } from '@/lib/api/recurring';
import { errorMessage } from '@/lib/api-client';
import { civilDateOf, formatDateNumeric } from '@/lib/format';
import { useCancelRecurring, useUpdateRecurring } from '../api/mutations';
import { CancelRecurringDialog, RecurringDialog } from './recurring-dialogs';
import type { RecurringSubmit } from './recurring-form';

const route = getRouteApi('/_autenticado');

type OverlayPatch = { previsto?: boolean | undefined; editarRecorrente?: string | undefined };

/**
 * Editar um recorrente por cima de qualquer tela logada (`?editarRecorrente=<id>`), sem ir para a
 * aba Recorrentes — aberto pelo painel "Previsto do mês" (§23.3). Com `?previsto` junto, ganha
 * "← Previsto do mês" (volta ao painel); fechar, salvar ou cancelar o recorrente fecham tudo.
 * Mesmas mutações e mensagens da aba (as invalidações atualizam o bloco e o painel).
 */
export function RecurringOverlay({ me }: { me: MeResponse }) {
  const search = route.useSearch();
  const navigate = useNavigate();
  const id = search.editarRecorrente;
  const today = civilDateOf(new Date());
  const detail = useQuery({ ...recurringQueryOptions(id ?? ''), enabled: Boolean(id) });
  const update = useUpdateRecurring();
  const cancel = useCancelRecurring();
  const [canceling, setCanceling] = useState<RecurringDto | null>(null);

  const setOverlay = (patch: OverlayPatch) => {
    void navigate({
      to: '.',
      resetScroll: false,
      search: (prev) => ({ ...prev, previsto: undefined, editarRecorrente: undefined, ...patch }),
    });
  };
  const close = () => {
    setOverlay({});
  };

  const submit = async (s: RecurringSubmit) => {
    const previous = detail.data;
    if (s.kind !== 'update' || !previous) return;
    const res = await update.mutateAsync({ id: s.id, body: s.body, previous });
    close();
    toast({
      tone: 'success',
      title: 'Recorrente atualizado',
      description:
        res.generated.length > 0
          ? 'O lançamento deste mês já saiu com a mudança.'
          : res.recurring.nextOccurrenceOn
            ? `Vale a partir de ${formatDateNumeric(res.recurring.nextOccurrenceOn, true)}.`
            : undefined,
    });
  };

  return (
    <>
      <RecurringDialog
        me={me}
        today={today}
        open={Boolean(id) && canceling === null}
        onOpenChange={(o) => {
          if (!o) close();
        }}
        mode="edit"
        recurring={detail.data}
        status={detail.isError ? 'error' : detail.data ? 'success' : 'pending'}
        errorText={detail.isError ? errorMessage(detail.error) : undefined}
        onRetry={() => void detail.refetch()}
        defaultScope={detail.data?.context === 'household' ? 'couple' : 'personal'}
        onSubmit={submit}
        onCancelRecurring={(r) => {
          setCanceling(r);
        }}
        back={
          search.previsto ? (
            <Button
              variant="ghost"
              size="sm"
              icon={<ArrowLeft aria-hidden="true" />}
              onClick={() => {
                setOverlay({ previsto: true });
              }}
              aria-label="Voltar para o previsto do mês"
            >
              Previsto do mês
            </Button>
          ) : undefined
        }
      />
      <CancelRecurringDialog
        target={canceling}
        onOpenChange={(o) => {
          if (!o) setCanceling(null);
        }}
        onConfirm={(r) => {
          cancel.mutate(r);
          toast({
            title: `${r.description} cancelado`,
            description: 'Os lançamentos já feitos continuam.',
          });
          setCanceling(null);
          close();
        }}
      />
    </>
  );
}
