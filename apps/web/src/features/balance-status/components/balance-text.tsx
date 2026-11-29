import { MoneyText } from '@/components/ui/money-text';
import { cn } from '@/lib/utils';

/**
 * Saldo (não fluxo): positivo na cor do texto, negativo em `negative` e sempre com o "−" — a
 * cor nunca é a única pista. Receitas/gastos usam `MoneyText` com `sign="always"` e tom semântico.
 */
export function BalanceText({ cents, className }: { cents: number; className?: string }) {
  return <MoneyText cents={cents} className={cn(className, cents < 0 && 'text-negative')} />;
}
