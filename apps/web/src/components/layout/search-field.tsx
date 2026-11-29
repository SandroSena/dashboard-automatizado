import { ArrowLeft, Layers, Search, X } from 'lucide-react';
import {
  Fragment,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CategoryDot, type CategoryColor } from '@/components/ui/data-table';
import { IconButton } from '@/components/ui/icon-button';
import { Kbd } from '@/components/ui/kbd';
import { MoneyText } from '@/components/ui/money-text';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDateShort, type Cents } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface SearchResult {
  id: string;
  /** Dia civil ISO ("2026-11-23"). */
  date: string;
  description: string;
  categoryName: string;
  /** Marca da categoria (cor, vazada se repetiria cor na lista, ou receita). */
  categoryColor: CategoryColor;
  /** Centavos com sinal (despesa negativa). */
  amountCents: Cents;
  scope: 'personal' | 'couple';
  /** Só no casal: quem pagou, do ponto de vista de quem vê ("você pagou" / "Laura pagou"). */
  paidBy?: { label: string; member: 1 | 2 };
  /**
   * Fase 6: as parcelas de uma compra num resultado só (abre a compra inteira). Total, período
   * e próxima parcela chegam da API depois (ausentes enquanto carregam).
   */
  purchase?: {
    groupId: string;
    installments: number;
    /** Total da compra, com sinal (despesa negativa). */
    totalCents?: Cents;
    /** "de 08 set a 08 jun/27" (1ª e última parcela, da API). */
    range?: string;
    next?: { date: string; number: number; amountCents: Cents };
  };
}

export interface SearchResults {
  personal: readonly SearchResult[];
  couple: readonly SearchResult[];
  /** Total de resultados no servidor (para "Ver todos os N resultados"). */
  total: number;
}

export type SearchStatus = 'idle' | 'loading' | 'error' | 'success';

export interface SearchFieldProps {
  /**
   * Chamado com o termo (debounce de 200ms). A busca é só de **leitura**: procura
   * lançamentos existentes do usuário + casal; nunca cria nem interpreta frases.
   */
  onQueryChange: (query: string) => void;
  results?: SearchResults;
  status?: SearchStatus;
  onSelect: (result: SearchResult) => void;
  onSeeAll: (query: string) => void;
  onRetry?: () => void;
  /** Atalhos globais `/` e Ctrl/⌘+K (ignorados quando o foco está em outro campo). */
  enableShortcut?: boolean;
  /** `inline` (cabeçalho desktop) ou `expanded` (mobile: largura total com voltar). */
  layout?: 'inline' | 'expanded';
  onBack?: () => void;
  /** Foca o campo ao montar (ex.: o usuário tocou na lupa do mobile). */
  focusOnMount?: boolean;
  defaultQuery?: string;
  /** Item ativo inicial (stories/estado documentado); o padrão é nenhum. */
  defaultActiveIndex?: number;
  debounceMs?: number;
  className?: string;
}

export const SEARCH_DEBOUNCE_MS = 200;

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Destaca o termo buscado com `accent-subtle`. */
function Highlight({ text, term }: { text: string; term: string }): ReactNode {
  const t = term.trim();
  if (!t) return text;
  const parts = text.split(new RegExp(`(${escapeRegExp(t)})`, 'gi'));
  return parts.map((part, i) =>
    part.toLocaleLowerCase('pt-BR') === t.toLocaleLowerCase('pt-BR') ? (
      <mark key={i} className="rounded-sm bg-accent-subtle text-text">
        {part}
      </mark>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  );
}

export function SearchField({
  onQueryChange,
  results,
  status = 'idle',
  onSelect,
  onSeeAll,
  onRetry,
  enableShortcut = true,
  layout = 'inline',
  onBack,
  focusOnMount = false,
  defaultQuery = '',
  defaultActiveIndex = -1,
  debounceMs = SEARCH_DEBOUNCE_MS,
  className,
}: SearchFieldProps) {
  const id = useId();
  const inputId = `${id}-input`;
  const listboxId = `${id}-listbox`;
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState(defaultQuery);
  const [focused, setFocused] = useState(focusOnMount);
  const [dismissed, setDismissed] = useState(false);
  const [activeIndex, setActiveIndex] = useState(defaultActiveIndex);
  const lastEmitted = useRef<string | null>(null);

  const term = query.trim();
  const expanded = layout === 'expanded';
  const options = results ? [...results.personal, ...results.couple] : [];
  const open = (focused || expanded) && !dismissed && term.length > 0 && status !== 'idle';
  const hasOptions = open && status === 'success' && options.length > 0;
  const active = hasOptions && activeIndex >= 0 ? options[activeIndex] : undefined;
  const optionId = (r: SearchResult) => `${id}-opt-${r.id}`;

  // Debounce: só repassa o termo depois de 200ms sem digitar.
  useEffect(() => {
    if (lastEmitted.current === term) return;
    const handle = setTimeout(() => {
      lastEmitted.current = term;
      onQueryChange(term);
    }, debounceMs);
    return () => {
      clearTimeout(handle);
    };
  }, [term, debounceMs, onQueryChange]);

  // Atalho global: "/" ou Ctrl/⌘+K focam a busca — exceto se o foco já estiver num campo.
  useEffect(() => {
    if (!enableShortcut) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const slash = e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey;
      const cmdK = (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k';
      if (!slash && !cmdK) return;
      if (isEditableTarget(e.target)) return;
      e.preventDefault();
      inputRef.current?.focus();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [enableShortcut]);

  useEffect(() => {
    if (focusOnMount) inputRef.current?.focus();
  }, [focusOnMount]);

  // Fecha ao sair do componente (campo + resultados): focusin/focusout nativos no contêiner.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const onFocusIn = () => {
      setFocused(true);
    };
    const onFocusOut = (e: FocusEvent) => {
      if (e.relatedTarget instanceof Node && root.contains(e.relatedTarget)) return;
      setFocused(false);
      setActiveIndex(-1);
    };
    root.addEventListener('focusin', onFocusIn);
    root.addEventListener('focusout', onFocusOut);
    return () => {
      root.removeEventListener('focusin', onFocusIn);
      root.removeEventListener('focusout', onFocusOut);
    };
  }, []);

  const updateQuery = (value: string) => {
    setQuery(value);
    setDismissed(false);
    setActiveIndex(-1);
  };

  const clear = () => {
    updateQuery('');
    inputRef.current?.focus();
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    switch (e.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        if (!hasOptions) {
          setDismissed(false);
          return;
        }
        e.preventDefault();
        const delta = e.key === 'ArrowDown' ? 1 : -1;
        setActiveIndex((i) => {
          if (i < 0) return delta === 1 ? 0 : options.length - 1;
          return (i + delta + options.length) % options.length;
        });
        return;
      }
      case 'Enter': {
        if (!open) return;
        e.preventDefault();
        if (active) onSelect(active);
        else if (term) onSeeAll(term);
        return;
      }
      case 'Escape': {
        // Busca aberta no lugar do cabeçalho (celular, desktop estreito): 1º Esc limpa, 2º fecha
        // (auditoria B4; antes eram três).
        if (expanded && onBack && (open || query)) {
          e.preventDefault();
          updateQuery('');
          setDismissed(true);
        } else if (open) {
          e.preventDefault();
          setDismissed(true);
          setActiveIndex(-1);
        } else if (query) {
          e.preventDefault();
          updateQuery('');
        } else if (expanded) {
          onBack?.();
        } else {
          inputRef.current?.blur();
        }
        return;
      }
    }
  };

  const renderOption = (r: SearchResult) => {
    const isActive = active?.id === r.id;
    if (r.purchase) return renderPurchase(r, r.purchase, isActive);
    return (
      <div
        key={r.id}
        id={optionId(r)}
        role="option"
        aria-selected={isActive}
        tabIndex={-1}
        onMouseDown={(e) => {
          e.preventDefault(); // mantém o foco no campo
        }}
        onClick={() => {
          onSelect(r);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onSelect(r);
        }}
        onMouseMove={() => {
          setActiveIndex(options.indexOf(r));
        }}
        className={cn(
          'press-row transition-fast relative grid cursor-pointer grid-cols-[3.25rem_1fr_auto] items-center gap-2 px-4 py-2',
          isActive &&
            'bg-interaction-hover before:absolute before:inset-y-0 before:left-0 before:w-0.75 before:bg-accent',
        )}
      >
        <span className="text-body-sm text-text-subtle tabular-nums">
          {formatDateShort(r.date)}
        </span>
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="truncate text-body text-text">
            <Highlight text={r.description} term={term} />
          </span>
          <span className="inline-flex items-center gap-1.5 text-body-sm text-text-subtle">
            {r.paidBy ? (
              <span
                aria-hidden="true"
                className={cn(
                  'size-2 shrink-0 rounded-full',
                  r.paidBy.member === 1 ? 'bg-member-a' : 'bg-member-b',
                )}
              />
            ) : (
              <CategoryDot color={r.categoryColor} />
            )}
            {r.paidBy ? r.paidBy.label : r.categoryName}
          </span>
        </span>
        <MoneyText cents={r.amountCents} className="text-body text-text" />
      </div>
    );
  };

  const optionEvents = (r: SearchResult) => ({
    onMouseDown: (e: { preventDefault: () => void }) => {
      e.preventDefault(); // mantém o foco no campo
    },
    onClick: () => {
      onSelect(r);
    },
    onKeyDown: (e: { key: string }) => {
      if (e.key === 'Enter') onSelect(r);
    },
    onMouseMove: () => {
      setActiveIndex(options.indexOf(r));
    },
  });

  /** Compra parcelada: "Seguro do carro · 10 parcelas", total e a próxima parcela embaixo. */
  const renderPurchase = (
    r: SearchResult,
    p: NonNullable<SearchResult['purchase']>,
    isActive: boolean,
  ) => (
    <div
      key={r.id}
      id={optionId(r)}
      role="option"
      aria-selected={isActive}
      tabIndex={-1}
      {...optionEvents(r)}
      className={cn(
        'relative grid cursor-pointer grid-cols-[3.25rem_1fr_auto] items-start gap-x-2 gap-y-1 px-4 py-2',
        isActive &&
          'bg-interaction-hover before:absolute before:inset-y-0 before:left-0 before:w-0.75 before:bg-accent',
      )}
    >
      <Layers aria-hidden="true" className="mt-0.5 size-4 text-text-subtle" />
      <span className="flex min-w-0 flex-col leading-tight">
        {/* flex-wrap: no 360 o selo desce para a linha de baixo em vez de cortar o nome. */}
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="truncate text-body text-text">
            <Highlight text={r.description} term={term} />
          </span>
          <Badge>{p.installments} parcelas</Badge>
        </span>
        <span className="flex flex-col text-body-sm text-text-subtle tablet:flex-row tablet:flex-wrap tablet:items-center tablet:gap-x-1.5">
          <span className="inline-flex items-center gap-1.5">
            {r.paidBy ? (
              <span
                aria-hidden="true"
                className={cn(
                  'size-2 shrink-0 rounded-full',
                  r.paidBy.member === 1 ? 'bg-member-a' : 'bg-member-b',
                )}
              />
            ) : (
              <CategoryDot color={r.categoryColor} />
            )}
            {r.paidBy ? r.paidBy.label : r.categoryName}
          </span>
          {/* No celular o período fica sempre na linha de baixo, sem o "·" puxando a linha
              (parecer final da Fase 6); do tablet para cima, na mesma linha com "·". */}
          {p.range ? (
            <span className="whitespace-nowrap">
              <span aria-hidden="true" className="hidden tablet:inline">
                ·{' '}
              </span>
              {p.range}
            </span>
          ) : null}
        </span>
      </span>
      {p.totalCents !== undefined ? (
        <MoneyText cents={p.totalCents} tone="semantic" className="text-body" />
      ) : (
        <Skeleton className="h-4 w-20" />
      )}
      {p.next ? (
        <span className="col-start-2 col-end-4 flex justify-between gap-2 text-body-sm text-text-subtle">
          <span>
            próxima: {formatDateShort(p.next.date)} · {p.next.number}/{p.installments}
          </span>
          <MoneyText cents={p.next.amountCents} tone="semantic" />
        </span>
      ) : null}
    </div>
  );

  const group = (key: 'personal' | 'couple', label: string, items: readonly SearchResult[]) => {
    if (items.length === 0) return null;
    const groupLabelId = `${id}-${key}`;
    return (
      <div role="group" aria-labelledby={groupLabelId}>
        <div
          role="presentation"
          id={groupLabelId}
          className="px-4 pt-3 pb-1 text-overline text-text-subtle uppercase"
        >
          {label} · {items.length}
        </div>
        {items.map(renderOption)}
      </div>
    );
  };

  let popupBody: ReactNode = null;
  if (open) {
    if (status === 'loading') {
      popupBody = (
        <div role="status" className="flex flex-col gap-3 px-4 py-4">
          <span className="sr-only">Buscando lançamentos…</span>
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      );
    } else if (status === 'error') {
      popupBody = (
        <div role="alert" className="flex flex-col items-start gap-2 px-4 py-4 text-body">
          <p>Não foi possível buscar agora. Verifique a conexão e tente de novo.</p>
          {onRetry ? (
            <Button variant="secondary" size="sm" onClick={onRetry}>
              Tentar de novo
            </Button>
          ) : null}
        </div>
      );
    } else if (options.length === 0) {
      popupBody = (
        <p role="status" className="px-4 py-4 text-body text-text">
          Nada encontrado para “{term}”. Tente outro termo ou um valor, como 45,90.
        </p>
      );
    } else if (results) {
      popupBody = (
        <>
          <div id={listboxId} role="listbox" aria-label="Resultados da busca" className="py-1">
            {group('personal', 'Pessoal', results.personal)}
            {group('couple', 'Casal', results.couple)}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 hairline-t">
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
              }}
              onClick={() => {
                onSeeAll(term);
              }}
              className="focus-ring rounded-sm text-body-sm font-semibold text-text hover:underline"
            >
              Ver todos os {results.total} resultados
            </button>
            <span
              aria-hidden="true"
              className="hidden items-center gap-1 text-label text-text-subtle desktop:inline-flex"
            >
              <Kbd>↑</Kbd>
              <Kbd>↓</Kbd> navegar · <Kbd>Enter</Kbd> abrir · <Kbd>Esc</Kbd> fechar
            </span>
          </div>
        </>
      );
    }
  }

  return (
    <div
      ref={rootRef}
      role="search"
      className={cn('relative', expanded ? 'w-full' : 'w-full max-w-80', className)}
    >
      <div
        className={cn(
          'flex items-center gap-2 transition-fast',
          expanded
            ? 'h-(--size-control-lg) rounded-control border border-border-input bg-surface px-1 focus-within:border-accent dark:bg-surface-raised'
            : 'h-(--size-control-md) border-b border-border-input px-1 focus-within:border-b-(length:--size-rule-width) focus-within:border-accent dark:rounded-t-control dark:bg-surface-raised',
        )}
      >
        {expanded && onBack ? (
          <IconButton label="Voltar" icon={<ArrowLeft />} size="md" onClick={onBack} hideTooltip />
        ) : null}
        <Search aria-hidden="true" className="ml-1 size-4 shrink-0 text-text-subtle" />
        <label htmlFor={inputId} className="sr-only">
          Buscar lançamentos
        </label>
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={hasOptions}
          aria-controls={hasOptions ? listboxId : undefined}
          aria-autocomplete="list"
          aria-activedescendant={active ? optionId(active) : undefined}
          aria-keyshortcuts={enableShortcut ? '/ Control+K Meta+K' : undefined}
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
          value={query}
          placeholder={focused ? 'Descrição, categoria ou valor' : 'Buscar lançamentos'}
          onChange={(e) => {
            updateQuery(e.target.value);
          }}
          onKeyDown={onKeyDown}
          className={cn(
            'h-full min-w-0 flex-1 bg-transparent text-body text-text outline-none',
            'placeholder:font-display placeholder:text-text-subtle placeholder:italic',
          )}
        />
        {query ? (
          <IconButton
            label="Limpar busca"
            icon={<X />}
            size="md"
            className="size-7 [&_svg]:size-4"
            onClick={clear}
            hideTooltip
          />
        ) : enableShortcut && !focused ? (
          <Kbd aria-hidden="true" className="mr-1">
            /
          </Kbd>
        ) : null}
      </div>

      {open ? (
        <div
          className={cn(
            'z-40 overflow-hidden bg-surface-overlay text-text',
            expanded
              ? 'mt-2 w-full'
              : 'absolute top-full left-0 mt-2 w-(--size-overlay-search) max-w-[calc(100vw-var(--space-400))] rounded-overlay border border-border shadow-overlay',
          )}
        >
          {popupBody}
        </div>
      ) : null}
    </div>
  );
}
