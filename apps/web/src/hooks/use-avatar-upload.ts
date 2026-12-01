import type { MeResponse } from '@repo/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { toast } from '@/components/ui/toast';
import { errorMessage, isApiError } from '@/lib/api-client';
import { AvatarImageError, prepareAvatarImage } from '@/lib/avatar-image';
import { removeAvatar, sessionKeys, setAvatar, withAvatarUrl } from '@/lib/session';

/** Mensagem amigável: preparo no navegador, 422 do servidor (motivo do campo) ou genérica. */
export function avatarErrorMessage(error: unknown): string {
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

export interface UseAvatarUploadOptions {
  /** Depois do envio (deu certo ou não) — ex.: devolver o foco ao botão. */
  onUploadSettled?: () => void;
}

/**
 * Trocar/remover a foto de perfil (Preferências e menu da conta usam o mesmo): prepara a imagem
 * no navegador, envia (`PUT /api/me/avatar`), mostra a prévia enquanto sobe, toasts no padrão do
 * app e invalida o `/api/me` (que também traz os membros do casal). Remover é otimista, com
 * rollback.
 */
export function useAvatarUpload({ onUploadSettled }: UseAvatarUploadOptions = {}) {
  const queryClient = useQueryClient();
  const [preview, setPreview] = useState<string | null>(null);

  // A prévia é uma URL temporária do blob: libera quando trocar ou sair da tela.
  useEffect(() => {
    if (!preview) return;
    return () => {
      URL.revokeObjectURL(preview);
    };
  }, [preview]);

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
      onUploadSettled?.();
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

  return {
    upload: (file: File) => {
      upload.mutate(file);
    },
    remove: () => {
      remove.mutate();
    },
    /** URL temporária da foto preparada enquanto sobe (`null` fora do envio). */
    preview,
    isUploading: upload.isPending,
    isRemoving: remove.isPending,
  };
}
