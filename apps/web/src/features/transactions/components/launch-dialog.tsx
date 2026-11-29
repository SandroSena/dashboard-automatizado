import type { MeResponse } from '@repo/shared';
import { useNavigate } from '@tanstack/react-router';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { toast } from '@/components/ui/toast';
import { civilDateOf, formatMoney } from '@/lib/format';
import { useLaunchStore } from '@/stores/launch-store';
import { useRecurringDraftStore } from '@/stores/recurring-draft-store';
import { useCreateTransaction } from '../api/mutations';
import { TransactionForm } from './transaction-form';

export interface LaunchDialogProps {
  me: MeResponse;
  /** Escopo da tela atual: o formulário começa nele (Casal só se houver casal). */
  scope: 'personal' | 'couple';
  layout?: 'auto' | 'dialog' | 'sheet';
}

/**
 * "Lançar" (botão do cabeçalho e da barra mobile): formulário completo em Dialog/folha. Ao
 * salvar, fecha, avisa e os resumos são buscados de novo; o item já aparece nas listas.
 */
export function LaunchDialog({ me, scope, layout }: LaunchDialogProps) {
  const open = useLaunchStore((s) => s.open);
  const preset = useLaunchStore((s) => s.preset);
  const setOpen = useLaunchStore((s) => s.setOpen);
  const create = useCreateTransaction(me);
  const today = civilDateOf(new Date());
  const navigate = useNavigate();
  const setDraft = useRecurringDraftStore((s) => s.setDraft);

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={setOpen}
      title="Lançar"
      description="Registre uma despesa ou receita. Também dá para lançar pelo Claude."
      layout={layout}
      size="lg"
    >
      {open ? (
        <TransactionForm
          me={me}
          today={today}
          defaultScope={preset.scope ?? scope}
          defaultType={preset.type}
          onCancel={() => {
            setOpen(false);
          }}
          onCreateRecurring={(draft) => {
            // Leva o que já foi preenchido para o "Novo recorrente" (aba Recorrentes).
            setDraft(draft);
            setOpen(false);
            void navigate({
              to: '/lancamentos/recorrentes',
              search: {
                recorrente: 'novo',
                escopo: draft.scope === 'couple' ? 'casal' : 'pessoal',
              },
            });
          }}
          onSubmit={async (submit) => {
            if (submit.kind !== 'create') return;
            const created = await create.mutateAsync(submit.body);
            setOpen(false);
            const first = created[0];
            toast({
              tone: 'success',
              title:
                created.length > 1
                  ? `${String(created.length)} parcelas lançadas`
                  : submit.body.type === 'income'
                    ? 'Receita lançada'
                    : 'Despesa lançada',
              ...(first
                ? {
                    description: `${first.description} · ${formatMoney(submit.body.amountCents)}`,
                  }
                : {}),
            });
          }}
        />
      ) : null}
    </ResponsiveDialog>
  );
}
