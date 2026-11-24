import type { InvitePreviewDto } from '@repo/shared';
import { Link } from '@tanstack/react-router';
import { RotateCw, Users } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { AuthLayout } from '@/components/layout/auth-layout';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { SkeletonLines } from '@/components/ui/skeleton';
import { textLinkClass } from '@/components/ui/text-link';
import { civilDateOf, formatDateShort } from '@/lib/format';

/** Estado da tela de convite — a rota resolve a partir da prévia, da sessão e do aceite. */
export type InviteView =
  | { kind: 'loading' }
  | { kind: 'missing' }
  | { kind: 'not-found' }
  | { kind: 'rate-limited'; message: string }
  | { kind: 'error'; message: string; onRetry: () => void }
  | { kind: 'closed'; status: Exclude<InvitePreviewDto['status'], 'pending'> }
  | {
      kind: 'pending';
      preview: InvitePreviewDto;
      /** Quem está na sessão; ausente = sem login. */
      viewer?: { displayName: string; email: string };
      accepting?: boolean;
      acceptError?: string;
      onAccept: () => void;
      onSignUp: () => void;
      onSignIn: () => void;
      /** Logado com a conta errada: sai e volta para /entrar guardando o convite. */
      onSwitchAccount?: () => void;
      switching?: boolean;
    };

const CLOSED_COPY: Record<
  Exclude<InvitePreviewDto['status'], 'pending'>,
  { title: string; body: string }
> = {
  expired: {
    title: 'Este convite expirou',
    body: 'Convites valem por alguns dias. Peça um link novo a quem convidou você.',
  },
  accepted: {
    title: 'Este convite já foi usado',
    body: 'Cada link vale para uma pessoa só. Se foi você, é só entrar na sua conta.',
  },
  revoked: {
    title: 'Este convite foi cancelado',
    body: 'Quem convidou cancelou este link. Peça um novo, se for o caso.',
  },
};

function BackHome() {
  return (
    <p>
      <Link to="/" className={textLinkClass}>
        Ir para o Finanças
      </Link>
    </p>
  );
}

function Pending({ view }: { view: Extract<InviteView, { kind: 'pending' }> }) {
  const { preview, viewer, accepting = false, acceptError } = view;
  const alertRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (acceptError) alertRef.current?.focus();
  }, [acceptError]);

  const expires = formatDateShort(civilDateOf(new Date(preview.expiresAt)));
  return (
    <>
      <div className="flex items-start gap-3 hairline-t hairline-b py-4">
        <Users
          aria-hidden="true"
          className="mt-0.5 size-(--size-icon-lg) shrink-0 text-text-subtle"
        />
        <dl className="flex flex-col gap-1">
          <dt className="sr-only">Casal</dt>
          <dd className="font-display text-section opsz-section text-text">
            {preview.householdName ?? 'Espaço do casal'}
          </dd>
          <dt className="sr-only">Convite</dt>
          <dd className="text-body-sm text-text-subtle">
            {preview.invitedByName ? `Convite de ${preview.invitedByName}` : 'Convite pendente'} ·
            válido até {expires}
          </dd>
        </dl>
      </div>
      <p className="text-body-sm text-text-subtle">
        No espaço do casal vocês veem só as despesas do casal, divididas meio a meio. Seus
        lançamentos pessoais continuam só seus.
        {preview.emailRestricted ? ' Este convite vale só para o e-mail convidado.' : null}
      </p>
      {acceptError ? (
        <FormAlert
          ref={alertRef}
          tabIndex={-1}
          tone="error"
          title="Não foi possível entrar no casal"
        >
          {acceptError}
        </FormAlert>
      ) : null}
      {viewer ? (
        <div className="flex flex-col gap-3">
          <Button
            size="lg"
            loading={accepting}
            onClick={view.onAccept}
            className="w-full tablet:w-auto tablet:self-start"
          >
            {accepting ? 'Entrando no casal…' : 'Entrar no casal'}
          </Button>
          <p className="text-body-sm text-text-subtle">
            Você vai entrar como {viewer.displayName} ({viewer.email}).{' '}
            {view.onSwitchAccount ? (
              <button
                type="button"
                className={textLinkClass}
                disabled={view.switching}
                onClick={view.onSwitchAccount}
              >
                Não é você? Entrar com outra conta
              </button>
            ) : null}
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-3 tablet:flex-row">
          <Button size="lg" onClick={view.onSignUp} className="w-full tablet:w-auto">
            Criar conta
          </Button>
          <Button
            size="lg"
            variant="secondary"
            onClick={view.onSignIn}
            className="w-full tablet:w-auto"
          >
            Já tenho conta
          </Button>
        </div>
      )}
    </>
  );
}

/** Tela `/convite`: prévia do convite e ação conforme a sessão (entrar no casal ou criar conta). */
export function InviteScreen({ view }: { view: InviteView }) {
  let title = 'Convite para o casal';
  let lead: ReactNode = null;
  let body: ReactNode = null;

  switch (view.kind) {
    case 'loading':
      lead = 'Conferindo o convite…';
      body = (
        <div aria-busy="true">
          <SkeletonLines lines={3} />
        </div>
      );
      break;
    case 'missing':
    case 'not-found':
      title = 'Convite não encontrado';
      lead =
        'O link pode estar incompleto. Confira se copiou o endereço inteiro ou peça um link novo.';
      body = <BackHome />;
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
          <FormAlert tone="error" title="Não conseguimos abrir o convite">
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
    case 'closed':
      title = CLOSED_COPY[view.status].title;
      lead = CLOSED_COPY[view.status].body;
      body = <BackHome />;
      break;
    case 'pending':
      title = view.preview.invitedByName
        ? `${view.preview.invitedByName} convidou você`
        : 'Você recebeu um convite';
      lead = 'Para dividir as despesas do casal no Finanças.';
      body = <Pending view={view} />;
      break;
  }

  return (
    <AuthLayout
      documentTitle="Convite · Finanças"
      overline="Espaço do casal"
      title={title}
      lead={lead}
    >
      {body}
    </AuthLayout>
  );
}
