import type { CategoryDto } from '@repo/shared';
import { useInfiniteQuery, useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { createLazyRoute, getRouteApi } from '@tanstack/react-router';
import { Plus, RotateCw, Search, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { MobileScopeTabs, useScope } from '@/app/layouts/app-shell';
import { ALL_MONTHS, MonthSelect } from '@/components/layout/month-select';
import { PageTitle } from '@/components/layout/page-title';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { FormAlert } from '@/components/ui/form-alert';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { inputClass } from '@/components/ui/text-field';
import { categoriesQueryOptions } from '@/lib/api/categories';
import {
  transactionQueryOptions,
  transactionsInfiniteOptions,
  type TransactionFilters,
} from '@/lib/api/transactions';
import { errorMessage } from '@/lib/api-client';
import { activeHousehold, PERSONAL_CONTEXT } from '@/lib/finance-context';
import { civilDateOf, monthOf, monthRange } from '@/lib/format';
import { PAYMENT_METHOD_LABEL, PAYMENT_METHODS } from '@/lib/labels';
import { meQueryOptions } from '@/lib/session';
import { cn } from '@/lib/utils';
import { openLaunch } from '@/stores/launch-store';
import { TransactionEditor } from '../components/transaction-editor';
import { TransactionList } from '../components/transaction-list';

const route = getRouteApi('/_autenticado/lancamentos');

const ALL = 'todas';
const PAGE_SIZE = 50;

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebounced(value);
    }, ms);
    return () => {
      window.clearTimeout(t);
    };
  }, [value, ms]);
  return debounced;
}

function ListSkeleton() {
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-4 pt-4">
      <span className="sr-only">Carregando lançamentos…</span>
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="flex items-center justify-between gap-4">
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="h-3 w-1/4" />
          </div>
          <Skeleton className="h-4 w-20" />
        </div>
      ))}
    </div>
  );
}

/** Lançamentos: filtros na URL, paginação por cursor, agrupados por dia, editar/excluir. */
export function TransactionsPage() {
  const { data: me } = useSuspenseQuery(meQueryOptions);
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const { scope } = useScope();
  const household = activeHousehold(me);
  const today = civilDateOf(new Date());

  const context: TransactionFilters['context'] =
    search.contexto === 'todos'
      ? 'all'
      : scope === 'couple' && household
        ? 'household'
        : 'personal';
  const filters: TransactionFilters = {
    context,
    ...(context === 'household' && household ? { householdId: household.id } : {}),
    ...(search.mes ? monthRange(search.mes) : {}),
    ...(search.categoria ? { categoryId: search.categoria } : {}),
    ...(search.tipo ? { type: search.tipo === 'receita' ? 'income' : 'expense' } : {}),
    ...(search.pagamento ? { paymentMethod: search.pagamento } : {}),
    ...(search.q ? { q: search.q } : {}),
  };
  const hasFilters = Boolean(
    search.mes || search.categoria || search.tipo || search.pagamento || search.q,
  );

  const list = useInfiniteQuery(transactionsInfiniteOptions(filters, PAGE_SIZE));
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];

  // Categorias para o filtro: do contexto atual (ou dos dois, em "pessoal e casal").
  const personalCats = useQuery({
    ...categoriesQueryOptions(PERSONAL_CONTEXT, true),
    enabled: context !== 'household',
  });
  const householdCats = useQuery({
    ...categoriesQueryOptions(
      household ? { kind: 'household', householdId: household.id } : PERSONAL_CONTEXT,
      true,
    ),
    enabled: Boolean(household) && context !== 'personal',
  });
  const categoryOptions = [
    ...(context !== 'household' ? (personalCats.data ?? []) : []),
    ...(context !== 'personal' ? (householdCats.data ?? []) : []),
  ]
    .sort((a: CategoryDto, b: CategoryDto) => a.name.localeCompare(b.name, 'pt-BR'))
    .map((c) => ({
      value: c.id,
      label: `${c.name}${context === 'all' && c.context === 'household' ? ' (casal)' : ''}${c.archived ? ' · arquivada' : ''}`,
    }));

  // Busca: digita livre, a URL acompanha depois de 300ms.
  const [q, setQ] = useState(search.q ?? '');
  const debouncedQ = useDebounced(q.trim(), 300);
  useEffect(() => {
    if ((search.q ?? '') === debouncedQ) return;
    void navigate({ search: (prev) => ({ ...prev, q: debouncedQ || undefined }), replace: true });
  }, [debouncedQ, search.q, navigate]);
  // A URL mudou por fora (busca do cabeçalho, "Limpar filtros"): o campo acompanha.
  const [urlQ, setUrlQ] = useState(search.q);
  if (urlQ !== search.q) {
    setUrlQ(search.q);
    if (q.trim() !== (search.q ?? '')) setQ(search.q ?? '');
  }

  // Edição: o lançamento aberto vive na URL (`?lancamento=`).
  const openId = search.lancamento;
  const cached = openId ? items.find((t) => t.id === openId) : undefined;
  const detail = useQuery({
    ...transactionQueryOptions(openId ?? ''),
    enabled: Boolean(openId),
    ...(cached ? { initialData: cached } : {}),
  });

  const setFilter = (patch: Partial<typeof search>) => {
    void navigate({ search: (prev) => ({ ...prev, ...patch }) });
  };
  const clearFilters = () => {
    setQ('');
    void navigate({
      search: (prev) => ({
        ...prev,
        mes: undefined,
        categoria: undefined,
        tipo: undefined,
        pagamento: undefined,
        q: undefined,
      }),
    });
  };

  const contextLabel =
    context === 'all' ? 'Pessoal e casal' : context === 'household' ? 'Casal' : 'Pessoal';

  return (
    <>
      <title>Lançamentos · Finanças</title>
      <PageTitle
        overline={`Lançamentos · ${contextLabel}`}
        title="Lançamentos"
        lead={
          context === 'household'
            ? 'Despesas do casal, de quem pagou cada uma. Toque num lançamento para editar.'
            : 'Tudo o que você lançou, do mais recente ao mais antigo. Toque num lançamento para editar.'
        }
      />
      <MobileScopeTabs />

      <div role="search" aria-label="Filtrar lançamentos" className="flex flex-col gap-3">
        <div className="relative">
          <label htmlFor="busca-lancamentos" className="sr-only">
            Buscar na descrição
          </label>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-text-subtle"
          />
          <input
            id="busca-lancamentos"
            type="search"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
            }}
            placeholder="Buscar na descrição"
            autoComplete="off"
            className={cn(inputClass, 'pl-9')}
          />
        </div>
        <div className="grid grid-cols-2 gap-3 tablet:grid-cols-3 desktop:grid-cols-5">
          <MonthSelect
            label="Período"
            labelHidden={false}
            allowAll
            value={search.mes ?? ALL_MONTHS}
            currentMonth={monthOf(today)}
            onValueChange={(v) => {
              setFilter({ mes: v === ALL_MONTHS ? undefined : v });
            }}
            className="col-span-2 tablet:col-span-1"
          />
          <Select
            label="Categoria"
            options={[{ value: ALL, label: 'Todas' }, ...categoryOptions]}
            value={search.categoria ?? ALL}
            onValueChange={(v) => {
              setFilter({ categoria: v === ALL ? undefined : v });
            }}
          />
          <Select
            label="Tipo"
            options={[
              { value: ALL, label: 'Todos' },
              { value: 'despesa', label: 'Despesas' },
              { value: 'receita', label: 'Receitas' },
            ]}
            value={search.tipo ?? ALL}
            onValueChange={(v) => {
              setFilter({ tipo: v === 'despesa' || v === 'receita' ? v : undefined });
            }}
          />
          <Select
            label="Pagamento"
            options={[
              { value: ALL, label: 'Todos' },
              ...PAYMENT_METHODS.map((m) => ({ value: m, label: PAYMENT_METHOD_LABEL[m] })),
            ]}
            value={search.pagamento ?? ALL}
            onValueChange={(v) => {
              setFilter({ pagamento: PAYMENT_METHODS.find((m) => m === v) });
            }}
          />
          {household ? (
            <Select
              label="Contexto"
              options={[
                { value: 'todos', label: 'Pessoal e casal' },
                { value: 'pessoal', label: 'Pessoal' },
                { value: 'casal', label: 'Casal' },
              ]}
              value={context === 'all' ? 'todos' : context === 'household' ? 'casal' : 'pessoal'}
              onValueChange={(v) => {
                void navigate({
                  search: (prev) => ({
                    ...prev,
                    categoria: undefined,
                    contexto: v === 'todos' ? 'todos' : undefined,
                    ...(v === 'pessoal' || v === 'casal' ? { escopo: v } : {}),
                  }),
                });
              }}
            />
          ) : null}
        </div>
        {hasFilters ? (
          <Button
            variant="ghost"
            size="sm"
            icon={<X aria-hidden="true" />}
            onClick={clearFilters}
            className="self-start"
          >
            Limpar filtros
          </Button>
        ) : null}
      </div>

      <div aria-live="polite" aria-busy={list.isFetching || undefined} className="flex flex-col">
        {list.isPending ? (
          <ListSkeleton />
        ) : list.isError ? (
          <div className="flex flex-col items-start gap-3 pt-4">
            <FormAlert tone="error" title="Não foi possível carregar os lançamentos">
              {errorMessage(list.error)}
            </FormAlert>
            <Button
              variant="secondary"
              icon={<RotateCw aria-hidden="true" />}
              onClick={() => void list.refetch()}
            >
              Tentar de novo
            </Button>
          </div>
        ) : items.length === 0 ? (
          hasFilters ? (
            <EmptyState
              title="Nada encontrado com esses filtros"
              description="Tente outro período, outra categoria ou um termo diferente."
              action={
                <Button variant="secondary" onClick={clearFilters}>
                  Limpar filtros
                </Button>
              }
            />
          ) : (
            <EmptyState
              title={
                context === 'household'
                  ? 'Nenhuma despesa do casal ainda'
                  : 'Nenhum lançamento ainda'
              }
              description="Lance pelo botão abaixo ou pelo Claude — por exemplo: “gastei 45 no iFood ontem”."
              action={
                <Button
                  icon={<Plus aria-hidden="true" />}
                  onClick={() => {
                    openLaunch({
                      type: 'expense',
                      scope: context === 'household' ? 'couple' : 'personal',
                    });
                  }}
                >
                  Lançar o primeiro gasto
                </Button>
              }
            />
          )
        ) : (
          <>
            <p className="sr-only" role="status">
              {items.length} lançamentos carregados{list.hasNextPage ? ', há mais' : ''}.
            </p>
            <TransactionList
              items={items}
              today={today}
              members={household?.members ?? []}
              showContext={context === 'all'}
              onOpen={(t) => {
                void navigate({ search: (prev) => ({ ...prev, lancamento: t.id }) });
              }}
            />
            <div className="flex justify-center pt-6">
              {list.hasNextPage ? (
                <Button
                  variant="secondary"
                  loading={list.isFetchingNextPage}
                  onClick={() => void list.fetchNextPage()}
                >
                  Carregar mais
                </Button>
              ) : (
                <p className="font-display text-body-sm text-text-subtle italic">
                  Isso é tudo{hasFilters ? ' com esses filtros' : ''}.
                </p>
              )}
            </div>
          </>
        )}
      </div>

      <TransactionEditor
        me={me}
        open={Boolean(openId)}
        onOpenChange={(open) => {
          if (!open) void navigate({ search: (prev) => ({ ...prev, lancamento: undefined }) });
        }}
        transaction={detail.data}
        status={detail.isError ? 'error' : detail.data ? 'success' : 'pending'}
        errorText={detail.isError ? errorMessage(detail.error) : undefined}
        onRetry={() => void detail.refetch()}
      />
    </>
  );
}

export const Route = createLazyRoute('/_autenticado/lancamentos')({
  component: TransactionsPage,
});
