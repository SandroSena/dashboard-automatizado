import type { MeResponse } from '@repo/shared';
import { Camera } from 'lucide-react';
import { useId, useRef, type ChangeEvent } from 'react';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { useAvatarUpload } from '@/hooks/use-avatar-upload';
import { AVATAR_ACCEPT } from '@/lib/avatar-image';
import { memberOrderOf } from '@/lib/session';

/**
 * Foto de perfil (Preferências → Conta): "Adicionar foto"/"Trocar foto" abre o seletor do sistema (no celular,
 * galeria ou câmera), a foto é preparada no navegador (quadrado central 512×512, WebP/JPEG até
 * 100 KB) e enviada; enquanto sobe, o círculo já mostra a prévia. "Remover" é direto (subir
 * outra foto desfaz) e volta às iniciais com atualização otimista.
 */
export function AvatarField({ me }: { me: MeResponse }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const changeRef = useRef<HTMLButtonElement>(null);
  const hintId = useId();
  const photo = useAvatarUpload({
    // O botão ficou desabilitado durante o envio (o foco cai no body): devolve a ele.
    onUploadSettled: () => {
      requestAnimationFrame(() => {
        if (document.activeElement === document.body || document.activeElement === null) {
          changeRef.current?.focus();
        }
      });
    },
  });

  const onFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Limpa para escolher o mesmo arquivo de novo (depois de um erro, por exemplo).
    event.target.value = '';
    if (file) photo.upload(file);
  };

  const src = photo.preview ?? me.avatarUrl;

  return (
    // Celular: a dica quebra em 3 linhas; o círculo alinha pelo topo (com o rótulo), não pelo meio.
    <div className="flex items-start gap-4 tablet:items-center">
      <Avatar
        displayName={me.displayName}
        member={memberOrderOf(me)}
        src={src}
        size="lg"
        className={photo.isUploading ? 'transition-fast opacity-70' : 'transition-fast'}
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
            loading={photo.isUploading}
            aria-describedby={hintId}
            onClick={() => inputRef.current?.click()}
          >
            {photo.isUploading ? 'Enviando foto…' : me.avatarUrl ? 'Trocar foto' : 'Adicionar foto'}
          </Button>
          {me.avatarUrl ? (
            <Button
              variant="ghost"
              className="max-desktop:h-11"
              disabled={photo.isUploading}
              onClick={() => {
                // "Remover" some da tela: o foco vai para "Adicionar foto" (não cai no começo da página).
                changeRef.current?.focus();
                photo.remove();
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
