import type { OAuthConnectionDto } from '@repo/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Laptop, MessageSquare, RotateCw } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { CopyField } from '@/components/ui/copy-field';
import { FormAlert } from '@/components/ui/form-alert';
import { SectionBlock } from '@/components/ui/section-header';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toast';
import { disconnectOAuth, oauthConnectionsQueryOptions, oauthKeys } from '@/lib/api/oauth';
import { errorMessage } from '@/lib/api-client';
import { civilDateOf, formatDateLong } from '@/lib/format';
import { ACCESS_LABEL } from '@/lib/labels';

const day = (iso: string) => formatDateLong(civilDateOf(new Date(iso)));
const nameOf = (c: OAuthConnectionDto) => c.clientName ?? 'Aplicativo sem nome';

/** Endereço do conector MCP nesta origem (produção: https://financas-familia-sena.vercel.app/mcp). */
export const mcpUrl = () => `${window.location.origin}/mcp`;

/** Como conectar: claude.ai/celular/Desktop (OAuth) e Claude Code. */
export function ConnectInstructions() {
  return (
    <div className="flex flex-col gap-4">
      <ol className="flex list-decimal flex-col gap-1 pl-5 text-body text-text">
        <li>
          No Claude (claude.ai, Desktop ou celular), abra <strong>Personalizar → Conectores</strong>
          , toque em <strong>Adicionar</strong> → “Adicionar conector personalizado” e cole a URL
          abaixo.
        </li>
        <li>
          Em <strong>Cliente OAuth</strong>, pode deixar o padrão (“Usar a identidade publicada do
          Claude”) ou escolher “Registrar automaticamente”: os dois funcionam.
        </li>
        <li>Entre com sua conta do Finanças e toque em “Permitir”.</li>
      </ol>
      <CopyField label="URL do conector" value={mcpUrl()} mono />
      <CopyField
        label="No Claude Code"
        value={`claude mcp add --transport http financas ${mcpUrl()}`}
        mono
        hint="Cole no terminal; na primeira vez o Claude Code abre o navegador para você permitir."
      />
    </div>
  );
}

/**
 * Conexões do Claude (OAuth): lista os aplicativos autorizados e desconecta na hora — os tokens
 * daquele aplicativo deixam de valer (o Claude pede para conectar de novo).
 */
export function ClaudeConnections() {
  const queryClient = useQueryClient();
  const list = useQuery(oauthConnectionsQueryOptions);
  const [removing, setRemoving] = useState<OAuthConnectionDto | null>(null);

  const disconnect = useMutation({
    mutationFn: (c: OAuthConnectionDto) => disconnectOAuth(c.id),
    onMutate: async (c) => {
      await queryClient.cancelQueries({ queryKey: oauthKeys.connections });
      const previous = queryClient.getQueryData<OAuthConnectionDto[]>(oauthKeys.connections);
      queryClient.setQueryData<OAuthConnectionDto[]>(oauthKeys.connections, (l) =>
        l?.filter((x) => x.id !== c.id),
      );
      return { previous };
    },
    onError: (e, _c, context) => {
      queryClient.setQueryData(oauthKeys.connections, context?.previous);
      toast({ tone: 'error', title: 'Não foi possível desconectar', description: errorMessage(e) });
    },
    onSuccess: (_v, c) => {
      toast({ tone: 'success', title: `${nameOf(c)} desconectado`, description: c.redirectHost });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: oauthKeys.connections }),
  });

  const items = list.data ?? [];

  return (
    <SectionBlock
      title="Conexões do Claude"
      subtitle={
        list.data
          ? items.length === 0
            ? 'Nenhuma ativa'
            : items.length === 1
              ? '1 conectado'
              : `${String(items.length)} conectados`
          : 'Claude no navegador, no Desktop e no celular'
      }
    >
      {list.isPending ? (
        <div role="status" className="flex flex-col gap-3">
          <span className="sr-only">Carregando conexões…</span>
          <Skeleton className="h-12 w-full" />
        </div>
      ) : list.isError ? (
        <div className="flex flex-col items-start gap-3">
          <FormAlert tone="error" title="Não foi possível carregar as conexões">
            {errorMessage(list.error)}
          </FormAlert>
          <Button
            variant="secondary"
            icon={<RotateCw aria-hidden="true" />}
            onClick={() => void list.refetch()}
          >
            Tentar de novo
          </Button>
        </div>
      ) : items.length === 0 ? (
        <>
          <p className="text-body text-text-subtle">
            Nenhuma conexão ainda. Para conectar, siga os passos:
          </p>
          <ConnectInstructions />
        </>
      ) : (
        <>
          <ul>
            {items.map((c) => (
              <li
                key={c.id}
                className="flex flex-col gap-2 py-3 hairline-b tablet:flex-row tablet:items-center"
              >
                {c.kind === 'loopback' ? (
                  <Laptop
                    aria-hidden="true"
                    className="hidden size-5 shrink-0 text-text-subtle tablet:block"
                  />
                ) : (
                  <MessageSquare
                    aria-hidden="true"
                    className="hidden size-5 shrink-0 text-text-subtle tablet:block"
                  />
                )}
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-body font-medium text-text">{nameOf(c)}</span>
                    <span className="text-body-sm text-text-subtle">{c.redirectHost}</span>
                    <Badge tone={c.scopes.includes('write') ? 'accent' : 'neutral'}>
                      {c.scopes.includes('write') ? ACCESS_LABEL.write : ACCESS_LABEL.read}
                    </Badge>
                  </span>
                  <span className="text-body-sm text-text-subtle">
                    Conectado em {day(c.connectedAt)} ·{' '}
                    {c.lastUsedAt ? `último uso em ${day(c.lastUsedAt)}` : 'ainda não usado'}
                    {c.kind === 'loopback' ? ' · programa no computador (Claude Code)' : ''}
                  </span>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  className="self-start tablet:self-center"
                  aria-label={`Desconectar ${nameOf(c)} (${c.redirectHost})`}
                  onClick={() => {
                    setRemoving(c);
                  }}
                >
                  Desconectar
                </Button>
              </li>
            ))}
          </ul>
          <details className="text-body-sm text-text-subtle">
            <summary className="focus-ring cursor-pointer rounded-sm">
              Como conectar outro aparelho
            </summary>
            <div className="mt-3">
              <ConnectInstructions />
            </div>
          </details>
        </>
      )}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(o) => {
          if (!o) setRemoving(null);
        }}
        title={`Desconectar ${removing ? nameOf(removing) : 'o Claude'}?`}
        description="Ele deixa de ver e lançar seus dados na hora, até você conectar de novo."
        confirmLabel="Desconectar"
        onConfirm={() => {
          if (removing) disconnect.mutate(removing);
          setRemoving(null);
        }}
      />
    </SectionBlock>
  );
}
