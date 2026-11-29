import type { MeResponse, TransactionDto } from '@repo/shared';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  transactionKeys,
  transactionQueryOptions,
  type TransactionPages,
} from '@/lib/api/transactions';
import { errorMessage } from '@/lib/api-client';
import { activeHousehold } from '@/lib/finance-context';
import { PurchasePanel } from './purchase-panel';
import { TransactionEditor } from './transaction-editor';

const route = getRouteApi('/_autenticado');

/** O lançamento já está numa lista em cache? (abre o editor sem esperar a rede). */
function findCachedTransaction(queryClient: QueryClient, id: string): TransactionDto | undefined {
  for (const [, data] of queryClient.getQueriesData<TransactionPages>({
    queryKey: transactionKeys.lists(),
  })) {
    for (const page of data?.pages ?? []) {
      const found = page.items.find((t) => t.id === id);
      if (found) return found;
    }
  }
  return undefined;
}

type OverlayPatch = {
  lancamento?: string | undefined;
  compra?: string | undefined;
  parcela?: string | undefined;
  voltar?: boolean | undefined;
  previsto?: boolean | undefined;
  editarRecorrente?: string | undefined;
};

/** Fechar = sai tudo da URL, inclusive o painel do previsto de onde o editor pode ter vindo. */
const CLOSED: OverlayPatch = {
  lancamento: undefined,
  compra: undefined,
  parcela: undefined,
  voltar: undefined,
  previsto: undefined,
  editarRecorrente: undefined,
};

/**
 * Editor de lançamento e painel "Compra parcelada" de qualquer tela logada, abertos pela URL
 * (`?lancamento=`, `?compra=`/`?parcela=`): a lista, a busca, "Próximas parcelas" e a saída do
 * casal levam até eles sem sair da tela. Editor → "Ver a compra inteira" → parcela → editor.
 * Vindo do painel "Previsto do mês" (`?previsto` junto), o editor ganha "← Previsto do mês".
 */
export function TransactionOverlays({ me }: { me: MeResponse }) {
  const search = route.useSearch();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const setOverlay = (patch: OverlayPatch) => {
    void navigate({
      to: '.',
      resetScroll: false,
      search: (prev) => ({ ...prev, ...CLOSED, ...patch }),
    });
  };

  const editorId = search.lancamento;
  const cached = editorId ? findCachedTransaction(queryClient, editorId) : undefined;
  const detail = useQuery({
    ...transactionQueryOptions(editorId ?? ''),
    enabled: Boolean(editorId),
    ...(cached ? { initialData: cached } : {}),
  });

  // Painel: pelo grupo (`compra`) ou descobrindo o grupo pela parcela (`parcela`).
  const panelOpen = !editorId && Boolean(search.compra ?? search.parcela);
  const viaInstallment = useQuery({
    ...transactionQueryOptions(search.parcela ?? ''),
    enabled: panelOpen && !search.compra && Boolean(search.parcela),
  });
  const groupId = search.compra ?? viaInstallment.data?.installment?.groupId;
  const resolveError =
    !search.compra && viaInstallment.isError
      ? viaInstallment.error
      : !search.compra && viaInstallment.data && !viaInstallment.data.installment
        ? new Error('Este lançamento não é parcelado.')
        : undefined;
  const parcela = search.parcela;
  const fromForecast = Boolean(search.previsto && editorId);

  return (
    <>
      <TransactionEditor
        me={me}
        open={Boolean(editorId)}
        onOpenChange={(open) => {
          if (!open) setOverlay({});
        }}
        transaction={detail.data}
        status={detail.isError ? 'error' : detail.data ? 'success' : 'pending'}
        errorText={detail.isError ? errorMessage(detail.error) : undefined}
        onRetry={() => void detail.refetch()}
        back={
          fromForecast ? (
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
        onOpenPurchase={(t) => {
          if (!t.installment) return;
          setOverlay({ compra: t.installment.groupId, parcela: t.id, voltar: true });
        }}
      />
      <PurchasePanel
        open={panelOpen}
        onClose={() => {
          setOverlay({});
        }}
        groupId={groupId}
        resolveError={resolveError}
        markedId={parcela}
        onBack={
          search.voltar && parcela
            ? () => {
                setOverlay({ lancamento: parcela });
              }
            : undefined
        }
        onOpenInstallment={(id) => {
          setOverlay({ lancamento: id });
        }}
        members={activeHousehold(me)?.members ?? []}
      />
    </>
  );
}
