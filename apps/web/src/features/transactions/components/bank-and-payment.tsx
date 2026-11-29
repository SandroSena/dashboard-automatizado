import type { Bank, ContextKind, PaymentMethod } from '@repo/shared';
import { BANK_LABEL, PAYMENT_METHOD_LABEL } from '@/lib/labels';

/**
 * "Nubank · Crédito" (lista L2, §22): o banco vem antes da forma de pagamento, só no pessoal
 * (o casal não tem banco). Só texto — nunca a cor da marca. O "·" é decorativo; o leitor de
 * tela ouve "banco Nubank, Crédito". Sem banco nem pagamento, não escreve nada.
 */
export function BankAndPayment({
  p,
  className,
}: {
  p: { context: ContextKind; bank: Bank | null; paymentMethod: PaymentMethod | null };
  className?: string;
}) {
  const bank = p.context === 'personal' ? p.bank : null;
  if (!bank && !p.paymentMethod) return null;
  return (
    <span className={className}>
      {bank ? (
        <>
          <span className="sr-only">banco </span>
          {BANK_LABEL[bank]}
        </>
      ) : null}
      {bank && p.paymentMethod ? (
        <>
          <span aria-hidden="true"> · </span>
          <span className="sr-only">, </span>
        </>
      ) : null}
      {p.paymentMethod ? PAYMENT_METHOD_LABEL[p.paymentMethod] : null}
    </span>
  );
}
