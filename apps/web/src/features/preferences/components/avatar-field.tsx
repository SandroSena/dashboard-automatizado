import type { MeResponse } from '@repo/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Camera } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { errorMessage, isApiError } from '@/lib/api-client';
import { AVATAR_ACCEPT, AvatarImageError, prepareAvatarImage } from '@/lib/avatar-image';
import { memberOrderOf, removeAvatar, sessionKeys, setAvatar, withAvatarUrl } from '@/lib/session';

/** Mensagem amigável: preparo no navegador, 422 do servidor (motivo do campo) ou genérica. */
function avatarErrorMessage(error: unknown): string {
  if (error instanceof AvatarImageError) return error.message;
  if (isApiError(error)) {
    if (error.status === 413) return 'A foto ficou grande demais. Tente outra imagem.';
    const field = error.problem.errors?.find((e) => e.path.replace(/^body\./, '') === 'image');
    if (field) return field.message;
  }
  return errorMessage(error);
}

/**
 * Espera a foto nova chegar ao cache do navegador antes de trocá-la na tela: assim o círculo
 * não volta às iniciais por um instante entre a foto antiga e a nova. Falhou ou demorou → segue.
 */
async function preload(url: string): Promise<void> {
  const img = new Image();
  img.src = url;
  if (typeof img.decode !== 'function') return;
  await Promise.race([
    img.decode().catch(() => undefined),
    new Promise((resolve) => setTimeout(resolve, 3000)),
  ]);
}

/**
 * Foto de perfil (Preferências → Conta): "Adicionar foto"/"Trocar foto" abre o seletor do sistema (no celular,
 * galeria ou câmera), a foto é preparada no navegador (quadrado central 256×256, WebP/JPEG até
 * 100 KB) e enviada; enquanto sobe, o círculo já mostra a prévia. "Remover" é direto (subir
 * outra foto desfaz) e volta às iniciais com atualização otimista.
 */
export function AvatarField({ me }: { me: MeResponse }) {
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const changeRef = useRef<HTMLButtonElement>(null);
  const hintId = useId();
  const [preview, setPreview] = useState<string | null>(null);

  // A prévia é uma URL temporária do blob: libera quando trocar ou sair da tela.
  useEffect(() => {
    if (!preview) return;
    return () => {
      URL.revokeObjectURL(preview);
    };
  }, [preview]);

  /** O botão ficou desabilitado durante o envio (o foco cai no body): devolve a ele. */
  const restoreFocus = () => {
    requestAnimationFrame(() => {
      if (document.activeElement === document.body || document.activeElement === null) {
        changeRef.current?.focus();
      }
    });
  };

  const upload = useMutation({
    mutationFn: async (file: File) => {
      const prepared = await prepareAvatarImage(file);
      setPreview(URL.createObjectURL(prepared.blob));
      const { avatarUrl } = await setAvatar(prepared.base64);
      await preload(avatarUrl);
      return avatarUrl;
    },
    onSuccess: (avatarUrl) => {
      const current = queryClient.getQueryData<MeResponse>(sessionKeys.me);
      if (current) queryClient.setQueryData(sessionKeys.me, withAvatarUrl(current, avatarUrl));
      toast({ tone: 'success', title: 'Foto atualizada' });
    },
    onError: (error) => {
      toast({
        tone: 'error',
        title: 'Não foi possível trocar a foto',
        description: avatarErrorMessage(error),
      });
    },
    onSettled: async () => {
      setPreview(null);
      restoreFocus();
      await queryClient.invalidateQueries({ queryKey: sessionKeys.me });
    },
  });

  const remove = useMutation({
    mutationFn: removeAvatar,
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: sessionKeys.me });
      const previous = queryClient.getQueryData<MeResponse>(sessionKeys.me);
      if (previous) queryClient.setQueryData(sessionKeys.me, withAvatarUrl(previous, null));
      return { previous };
    },
    onError: (error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(sessionKeys.me, context.previous);
      toast({
        tone: 'error',
        title: 'Não foi possível remover a foto',
        description: errorMessage(error),
      });
    },
    onSuccess: () => {
      toast({ tone: 'success', title: 'Foto removida' });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: sessionKeys.me }),
  });

  const onFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Limpa para escolher o mesmo arquivo de novo (depois de um erro, por exemplo).
    event.target.value = '';
    if (file) upload.mutate(file);
  };

  const src = preview ?? me.avatarUrl;

  return (
    // Celular: a dica quebra em 3 linhas; o círculo alinha pelo topo (com o rótulo), não pelo meio.
    <div className="flex items-start gap-4 tablet:items-center">
      <Avatar
        displayName={me.displayName}
        member={memberOrderOf(me)}
        src={src}
        size="lg"
        className={upload.isPending ? 'transition-fast opacity-70' : 'transition-fast'}
      />
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-col gap-0.5">
          <p className="text-label text-text">Foto de perfil</p>
          <p id={hintId} className="text-body-sm text-text-subtle">
            Aparece no menu da conta e para o seu par no espaço do casal. JPG, PNG ou WebP.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            ref={changeRef}
            variant="secondary"
            icon={<Camera aria-hidden="true" />}
            className="max-desktop:h-11"
            loading={upload.isPending}
            aria-describedby={hintId}
            onClick={() => inputRef.current?.click()}
          >
            {upload.isPending ? 'Enviando foto…' : me.avatarUrl ? 'Trocar foto' : 'Adicionar foto'}
          </Button>
          {me.avatarUrl ? (
            <Button
              variant="ghost"
              className="max-desktop:h-11"
              disabled={upload.isPending}
              onClick={() => {
                // "Remover" some da tela: o foco vai para "Adicionar foto" (não cai no começo da página).
                changeRef.current?.focus();
                remove.mutate();
              }}
            >
              Remover
            </Button>
          ) : null}
        </div>
      </div>
      {/* Fora da ordem do Tab: o teclado usa o botão "Adicionar/Trocar foto", que abre este seletor. */}
      <input
        ref={inputRef}
        type="file"
        accept={AVATAR_ACCEPT}
        aria-label="Escolher foto de perfil"
        tabIndex={-1}
        className="sr-only"
        onChange={onFile}
      />
    </div>
  );
}
