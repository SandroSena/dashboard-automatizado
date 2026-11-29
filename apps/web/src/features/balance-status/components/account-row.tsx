import { ChevronDown } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { useId, useRef, useState, type ReactNode } from 'react';
import { MoneyText } from '@/components/ui/money-text';
import { inlineLinkClass } from '@/components/ui/text-link';
import { formatDateNumeric } from '@/lib/format';
import { cn } from '@/lib/utils';
import { plural } from '../lib/text';

export interface AccountItem {
  key: string;
  date: string;
  label: string;
  /** Centavos com sinal (receita +, gasto −). */
  cents: number;
}

/** Acima disto a lista ganha um "Esconder" também no fim (não precisa voltar rolando). */
const LONG_LIST = 10;

/**
 * Botão de texto que abre/fecha a lista: alvo de toque maior que o desenho (pseudo-elemento —
 * 24px visíveis, ~40px no dedo), sem seleção no toque longo e com cor no `:active`.
 */
const toggleClass =
  "focus-ring transition-fast relative inline-flex min-h-6 items-center gap-1 rounded-sm text-left text-body-sm text-text-subtle select-none underline-offset-4 before:absolute before:-inset-x-1.5 before:-inset-y-2 before:content-[''] hover:text-text hover:underline active:text-text";

/** Linha da conta: rótulo + apoio à esquerda, valor à direita (algarismos tabulares). */
export function AccountRow({
  label,
  hint,
  value,
  items,
  itemsLabel,
  total,
  moreLink,
}: {
  label: string;
  hint?: string;
  value: ReactNode;
  /** Itens que a linha abre (botão "ver os N"). A API manda no máximo 100. */
  items?: readonly AccountItem[];
  itemsLabel?: string;
  /** Quantos itens existem de verdade (`count` da API; pode passar dos que vieram). */
  total?: number;
  /** Mês para "Ver todos em Lançamentos" (só lançamentos; recorrentes não têm essa lista). */
  moreLink?: { month: string };
}) {
  const listId = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const expandable = items !== undefined && items.length > 0;
  const missing = expandable && total !== undefined ? total - items.length : 0;
  return (
    <li className="py-2.5 hairline-b last:border-b-0">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-body text-text">{label}</p>
          {hint ? (
            // Os nomes podem ter até 200 caracteres: duas linhas no máximo (a lista completa
            // abre logo abaixo; no computador o texto inteiro fica no `title`).
            <p
              title={hint}
              className="line-clamp-2 text-body-sm text-pretty break-words text-text-subtle"
            >
              {hint}
            </p>
          ) : null}
          {expandable ? (
            <button
              ref={toggleRef}
              type="button"
              aria-expanded={open}
              aria-controls={listId}
              onClick={() => {
                setOpen((o) => !o);
              }}
              className={cn(toggleClass, 'mt-1')}
            >
              {open ? 'Esconder' : (itemsLabel ?? 'Ver os itens')}
              <ChevronDown
                aria-hidden="true"
                className={cn('size-(--size-icon-sm) transition-fast', open && 'rotate-180')}
              />
            </button>
          ) : null}
        </div>
        <div className="shrink-0 text-right text-body font-medium whitespace-nowrap tabular-nums">
          {value}
        </div>
      </div>
      {expandable ? (
        // Sempre montada: abre e fecha com altura + opacidade (`data-collapse`, globals.css);
        // fechada fica `visibility: hidden` (fora do foco e do leitor de tela).
        <div id={listId} data-collapse="" data-open={open ? '' : undefined}>
          <div>
            <ul className="flex flex-col gap-1 pt-2 pl-3">
              {items.map((i) => (
                <li key={i.key} className="flex items-start gap-3 text-body-sm">
                  <span className="w-11 shrink-0 text-text-subtle tabular-nums">
                    {formatDateNumeric(i.date)}
                  </span>
                  <span
                    className="line-clamp-2 min-w-0 flex-1 break-words text-text"
                    title={i.label}
                  >
                    {i.label}
                  </span>
                  <MoneyText
                    cents={i.cents}
                    sign="always"
                    tone="semantic"
                    className="shrink-0 whitespace-nowrap"
                  />
                </li>
              ))}
            </ul>
            {missing > 0 ? (
              <p className="pt-2 pl-3 text-body-sm text-pretty text-text-subtle">
                E mais {plural(missing, 'item', 'itens')}: a lista mostra os {items.length}{' '}
                primeiros.
                {moreLink ? (
                  <>
                    {' '}
                    <Link
                      to="/lancamentos"
                      search={{ mes: moreLink.month }}
                      className={inlineLinkClass}
                    >
                      Ver todos em Lançamentos
                    </Link>
                  </>
                ) : null}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
      {expandable && open && items.length > LONG_LIST ? (
        <button
          type="button"
          aria-controls={listId}
          onClick={() => {
            setOpen(false);
            toggleRef.current?.focus({ preventScroll: true });
            toggleRef.current?.scrollIntoView({ block: 'nearest' });
          }}
          className={cn(toggleClass, 'mt-2 ml-3')}
        >
          Esconder a lista
          <ChevronDown aria-hidden="true" className="size-(--size-icon-sm) rotate-180" />
        </button>
      ) : null}
    </li>
  );
}
