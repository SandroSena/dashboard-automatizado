import type { OAuthRequestDto } from '@repo/shared';
import { Check, Laptop, RotateCw, ShieldCheck, TriangleAlert, X } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import { AuthLayout } from '@/components/layout/auth-layout';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { MorphButton } from '@/components/ui/morph-button';
import { SkeletonLines } from '@/components/ui/skeleton';
import { textLinkClass } from '@/components/ui/text-link';
import { ACCESS_HINT, ACCESS_LABEL } from '@/lib/labels';
import { cn } from '@/lib/utils';

/** Nome declarado pelo cliente — nunca afirmamos "Claude" sem ele dizer. */
export const clientNameOf = (request: OAuthRequestDto): string | null => request.client.name;

export const EXPIRED_TEXT =
  'Este pedido de conexão expirou. Volte ao Claude e tente conectar de novo.';

/** Estado da tela `/autorizar` — a rota resolve a partir do pedido e da decisão. */
export type ConsentView =
  | { kind: 'loading' }
  | { kind: 'expired' }
  | { kind: 'rate-limited'; message: string }
  | { kind: 'error'; message: string; onRetry: () => void }
  | { kind: 'redirecting'; accepted: boolean }
  | {
      kind: 'ready';
      request: OAuthRequestDto;
      allowWrite: boolean;
      onAllowWriteChange: (allow: boolean) => void;
      /** Decisão em andamento: botões desabilitados (o pedido é de uso único). */
      deciding: 'accept' | 'deny' | null;
      decideError?: string;
      onAccept: () => void;
      onDeny: () => void;
      onSwitchAccount: () => void;
      /** Nome do(a) parceiro(a) no casal: o que o aplicativo **não** vê (só com casal). */
      partnerName?: string;
    };

function safeHttpsUri(uri: string | null): string | null {
  if (!uri) return null;
  try {
    const url = new URL(uri);
    return url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

function Ready({ view }: { view: Extract<ConsentView, { kind: 'ready' }> }) {
  const { request, allowWrite, deciding, decideError } = view;
  const writeId = useId();
  const alertRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (decideError) alertRef.current?.focus();
  }, [decideError]);
  const busy = deciding !== null;
  const clientUri = safeHttpsUri(request.client.uri);
  const name = clientNameOf(request);

  return (
    <>
      <dl className="flex flex-col gap-1 hairline-t hairline-b py-4">
        <dt className="sr-only">Aplicativo</dt>
        <dd className="font-display text-section text-text opsz-section">
          {request.client.name ?? 'Um aplicativo'}
        </dd>
        <dd className="text-body-sm text-text-subtle">
          Nome informado pelo aplicativo
          {clientUri ? (
            <>
              {' · '}
              <a
                href={clientUri}
                target="_blank"
                rel="noreferrer noopener"
                className={textLinkClass}
              >
                {new URL(clientUri).host}
              </a>
            </>
          ) : null}
        </dd>
        <dt className="sr-only">Destino da resposta</dt>
        <dd className="text-body text-text">
          A resposta será enviada para{' '}
          <strong className="font-semibold">{request.redirect.host}</strong>.
        </dd>
      </dl>

      {request.redirect.kind === 'loopback' ? (
        <FormAlert tone="warning" title="Programa no seu computador">
          Este pedido vem de um programa no seu computador (Claude Code). Só continue se foi você
          quem iniciou a conexão agora.
        </FormAlert>
      ) : null}

      <section aria-labelledby={`${writeId}-perm`} className="flex flex-col gap-3">
        <h2 id={`${writeId}-perm`} className="text-overline text-text-subtle uppercase">
          O que ele poderá fazer
        </h2>
        <ul className="flex flex-col gap-2">
          {request.scopes
            .filter((s) => s.required)
            .map((s) => (
              <li key={s.scope} className="flex items-start gap-2 text-body text-text">
                <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-positive" />
                {s.label}
              </li>
            ))}
        </ul>
        <p aria-live="polite" className="text-body-sm text-text-subtle">
          Permissão escolhida:{' '}
          <strong className="font-semibold text-text">
            {allowWrite ? ACCESS_LABEL.write : ACCESS_LABEL.read}
          </strong>
        </p>
        {request.scopes
          .filter((s) => !s.required)
          .map((s) => (
            <div
              key={s.scope}
              className={cn(
                'group/choice flex items-start gap-3 rounded-control border border-border px-3 py-2.5',
                'has-checked:border-accent has-checked:bg-accent-subtle',
                'has-focus-visible:outline-(length:--size-focus-ring-width) has-focus-visible:outline-offset-(--size-focus-ring-offset) has-focus-visible:outline-focus has-focus-visible:outline-solid',
              )}
            >
              <input
                id={writeId}
                type="checkbox"
                checked={allowWrite}
                disabled={busy}
                aria-describedby={`${writeId}-desc`}
                onChange={(e) => {
                  view.onAllowWriteChange(e.target.checked);
                }}
                className="mt-0.5 size-4 shrink-0 cursor-pointer accent-accent outline-none"
              />
              <span className="flex flex-col">
                <label htmlFor={writeId} className="cursor-pointer text-body font-medium text-text">
                  Permitir também lançar e alterar
                </label>
                <span
                  id={`${writeId}-desc`}
                  className="text-body-sm text-text-subtle group-has-checked/choice:text-text"
                >
                  {ACCESS_HINT.write} Sem isso: {ACCESS_LABEL.read.toLowerCase()}.
                </span>
              </span>
            </div>
          ))}
      </section>

      {view.partnerName ? (
        <section aria-labelledby={`${writeId}-protected`} className="flex flex-col gap-3">
          <h2 id={`${writeId}-protected`} className="text-overline text-text-subtle uppercase">
            O que fica protegido
          </h2>
          <ul className="flex flex-col gap-2">
            <li className="flex items-start gap-2 text-body text-text">
              <X aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-negative" />
              <span>
                Os lançamentos pessoais de {view.partnerName}: só {view.partnerName} vê
              </span>
            </li>
          </ul>
        </section>
      ) : null}

      <p className="flex items-start gap-2 text-body-sm text-text-subtle">
        <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        {name ?? 'Este aplicativo'} vê só o que você vê no painel: seus lançamentos pessoais e os do
        casal. Você pode desconectar a qualquer momento em Preferências → Conexões do Claude.
      </p>

      {decideError ? (
        <FormAlert ref={alertRef} tabIndex={-1} tone="error" title="Não foi possível concluir">
          {decideError}
        </FormAlert>
      ) : null}

      <div className="flex flex-col gap-3 tablet:flex-row-reverse tablet:justify-end">
        <MorphButton
          size="lg"
          state={deciding === 'accept' ? 'loading' : 'idle'}
          labels={{ idle: 'Permitir', loading: 'Permitindo', done: 'Pronto' }}
          disabled={busy}
          onClick={view.onAccept}
          className="w-full tablet:w-auto"
        />
        <Button
          size="lg"
          variant="secondary"
          loading={deciding === 'deny'}
          disabled={busy}
          onClick={view.onDeny}
          className="w-full tablet:w-auto"
        >
          Cancelar
        </Button>
      </div>

      <p className="hairline-t pt-4 text-body-sm text-text-subtle">
        Entrando como {request.user.displayName} ({request.user.email}).{' '}
        <button
          type="button"
          className={textLinkClass}
          disabled={busy}
          onClick={view.onSwitchAccount}
        >
          Não é você? Sair
        </button>
      </p>
    </>
  );
}

/** Tela `/autorizar`: consentimento do conector do Claude (página de passagem, sem o shell). */
export function ConsentScreen({ view }: { view: ConsentView }) {
  let title = 'Conectar um aplicativo ao Finanças';
  let lead: string | null = null;
  let body;

  switch (view.kind) {
    case 'loading':
      lead = 'Conferindo o pedido…';
      body = <SkeletonLines lines={5} label="Carregando o pedido de conexão" />;
      break;
    case 'expired':
      title = 'Pedido expirado';
      body = (
        <FormAlert tone="warning" title="Não dá para continuar por aqui">
          {EXPIRED_TEXT}
        </FormAlert>
      );
      break;
    case 'rate-limited':
      body = (
        <FormAlert tone="warning" title="Muitas tentativas">
          {view.message}
        </FormAlert>
      );
      break;
    case 'error':
      body = (
        <>
          <FormAlert tone="error" title="Não conseguimos abrir o pedido">
            {view.message}
          </FormAlert>
          <Button
            variant="secondary"
            icon={<RotateCw aria-hidden="true" />}
            onClick={view.onRetry}
            className="self-start"
          >
            Tentar de novo
          </Button>
        </>
      );
      break;
    case 'redirecting':
      title = view.accepted ? 'Conexão autorizada' : 'Conexão cancelada';
      body = (
        <p role="status" className="flex items-center gap-2 text-body text-text">
          <Laptop aria-hidden="true" className="size-5 text-text-subtle" />
          Voltando ao Claude…
        </p>
      );
      break;
    case 'ready':
      title = `Conectar ${clientNameOf(view.request) ?? 'um aplicativo'} ao Finanças`;
      lead = 'Confira quem está pedindo acesso e o que ele poderá fazer.';
      body = <Ready view={view} />;
      break;
  }

  return (
    <AuthLayout
      documentTitle={`${title} · Finanças`}
      overline="Autorização"
      title={title}
      lead={
        view.kind === 'ready' ? (
          <>
            <strong className="font-semibold text-text">
              {view.request.client.name ?? 'Um aplicativo'}
            </strong>{' '}
            quer acessar sua conta do Finanças. {lead}
          </>
        ) : (
          lead
        )
      }
    >
      {body}
      {view.kind === 'expired' ? (
        <p className="flex items-start gap-2 text-body-sm text-text-subtle">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          Pedidos de conexão valem por 10 minutos e só podem ser usados uma vez.
        </p>
      ) : null}
    </AuthLayout>
  );
}
