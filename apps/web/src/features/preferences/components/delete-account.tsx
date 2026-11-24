import type { MeResponse } from '@repo/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useRouter } from '@tanstack/react-router';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormAlert } from '@/components/ui/form-alert';
import { TextField } from '@/components/ui/text-field';
import { textLinkClass } from '@/components/ui/text-link';
import { toast } from '@/components/ui/toast';
import { errorMessage, fieldErrorsFromProblem } from '@/lib/api-client';
import { hasHousehold, deleteAccount } from '@/lib/session';

/**
 * Excluir conta (CLAUDE.md): apaga todos os dados pessoais; exige ter saído do casal (saldo
 * zerado) e confirmação forte digitando o e-mail. O servidor confere de novo (409 / erro de campo).
 */
export function DeleteAccount({ me }: { me: MeResponse }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const inCouple = hasHousehold(me);
  const remove = useMutation({
    mutationFn: () => deleteAccount(email.trim()),
    onSuccess: async () => {
      setOpen(false);
      await router.navigate({ to: '/entrar', replace: true });
      queryClient.clear();
      toast({ title: 'Conta excluída', description: 'Seus dados pessoais foram apagados.' });
    },
  });
  const fieldError = fieldErrorsFromProblem(remove.error, ['confirmEmail'] as const)[0]?.message;
  const matches = email.trim().toLowerCase() === me.email.toLowerCase();

  if (inCouple) {
    return (
      <FormAlert tone="info" title="Antes, saia do casal">
        Para excluir a conta, primeiro acertem as contas e saia do{' '}
        <Link to="/" search={{ escopo: 'casal' }} className={textLinkClass}>
          espaço do casal
        </Link>
        . O histórico do casal continua para quem fica.
      </FormAlert>
    );
  }

  return (
    <div className="flex flex-col items-start gap-3">
      <p className="max-w-prose text-body text-text-subtle">
        Apaga seus lançamentos, categorias, orçamentos e tokens. Não dá para desfazer.
      </p>
      <Button
        variant="danger"
        icon={<Trash2 aria-hidden="true" />}
        onClick={() => {
          setEmail('');
          remove.reset();
          setOpen(true);
        }}
      >
        Excluir minha conta
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Excluir sua conta?"
        description={
          <>
            Todos os seus dados pessoais serão apagados para sempre. Para confirmar, digite o seu
            e-mail: <strong className="font-semibold text-text">{me.email}</strong>
          </>
        }
        confirmLabel="Excluir conta"
        confirmDisabled={!matches}
        loading={remove.isPending}
        error={remove.isError && !fieldError ? errorMessage(remove.error) : undefined}
        onConfirm={() => {
          if (matches) remove.mutate();
        }}
      >
        <TextField
          label="Seu e-mail"
          type="email"
          autoComplete="off"
          spellCheck={false}
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
          }}
          error={fieldError}
        />
      </ConfirmDialog>
    </div>
  );
}
