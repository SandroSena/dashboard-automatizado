import type { CategoryDto } from '@repo/shared';
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  useSuspenseQuery,
} from '@tanstack/react-query';
import { createLazyRoute, getRouteApi } from '@tanstack/react-router';
import { Plus, Repeat, Search, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { MobileScopeTabs, useScope } from '@/app/layouts/app-shell';
import { LaunchesTabs, MobileLaunchesHeader } from '@/components/layout/launches-tabs';
import { ALL_MONTHS, MonthSelect } from '@/components/layout/month-select';
import { PageTitle } from '@/components/layout/page-title';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { LoadError } from '@/components/ui/load-error';
import { SegmentedFilter } from '@/components/ui/segmented-filter';
import { Select } from '@/components/ui/select';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { LoadingRegion, LoadingStatus, Skeleton } from '@/components/ui/skeleton';
import { inputClass } from '@/components/ui/text-field';
import { textLinkClass } from '@/components/ui/text-link';
import { DESKTOP_QUERY, useMediaQuery } from '@/hooks/use-media-query';
import { categoriesQueryOptions } from '@/lib/api/categories';
import { summaryQueryOptions } from '@/lib/api/dashboard-month';
import { useMaxSelectableMonth } from '@/lib/api/month-range';
import { installmentPurchasesInfiniteOptions } from '@/lib/api/installments';
import { recurringQueryOptions } from '@/lib/api/recurring';
import { transactionsInfiniteOptions, type TransactionFilters } from '@/lib/api/transactions';
import { errorMessage } from '@/lib/api-client';
import { activeHousehold, PERSONAL_CONTEXT } from '@/lib/finance-context';
import { civilDateOf, formatMonthTitle, monthOf, monthRange } from '@/lib/format';
import {
  BANK_LABEL,
  BANK_NONE_LABEL,
  BANKS,
  bankFilterFromUrl,
  bankUrlValue,
  BANK_URL_VALUES,
  PAYMENT_METHOD_LABEL,
  PAYMENT_METHODS,
} from '@/lib/labels';
import { meQueryOptions } from '@/lib/session';
import { cn } from '@/lib/utils';
import { openLaunch } from '@/stores/launch-store';
import { monthLede } from '../lib/month-lede';
import { PurchaseList } from '../components/purchase-list';
import { TransactionList } from '../components/transaction-list';

const route = getRouteApi('/_autenticado/lancamentos');

const ALL = 'todas';
const PAGE_SIZE = 50;

/** O que a lista mostra (segmentado do topo): tipo ou "Só parcelados". */
type Show = 'todos' | 'despesas' | 'receitas' | 'parcelados';
const SHOW_OPTIONS: readonly { value: Show; label: string }[] = [
  { value: 'todos', label: 'Todos' },
  { value: 'despesas', label: 'Despesas' },
  { value: 'receitas', label: 'Receitas' },
  { value: 'parcelados', label: 'Só parcelados' },
];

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
    <LoadingStatus label="Carregando lançamentos…" className="flex flex-col">
      <div className="hairline-b pt-4 pb-2">
        <Skeleton className="h-3 w-32" />
      </div>
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="flex items-center justify-between gap-4 hairline-b py-3">
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="h-3 w-1/4" />
          </div>
          <Skeleton className="h-4 w-20" />
        </div>
      ))}
    </LoadingStatus>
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
  // Banco só existe no pessoal: com Contexto = Casal o filtro some (e um `banco` na URL é ignorado).
  const showBank = context !== 'household';
  const banco = showBank ? search.banco : undefined;
  const filters: TransactionFilters = {
    context,
    ...(context === 'household' && household ? { householdId: household.id } : {}),
    ...(search.mes ? monthRange(search.mes) : {}),
    ...(search.categoria ? { categoryId: search.categoria } : {}),
    ...(search.tipo ? { type: search.tipo === 'receita' ? 'income' : 'expense' } : {}),
    ...(search.pagamento ? { paymentMethod: search.pagamento } : {}),
    ...(banco ? { bank: bankFilterFromUrl(banco) } : {}),
    ...(search.q ? { q: search.q } : {}),
    ...(search.parcelados ? { installments: 'only' as const } : {}),
    ...(search.recorrente ? { recurringId: search.recorrente } : {}),
  };
  const hasFilters = Boolean(
    search.mes ||
    search.categoria ||
    search.tipo ||
    search.pagamento ||
    banco ||
    search.q ||
    search.parcelados ||
    search.recorrente,
  );
  // "Só parcelados" (Fase 6, opção C): por padrão uma linha por compra (L2); "Por dia" volta à
  // lista de sempre, só com as parcelas.
  const byPurchase = search.parcelados === true && search.ver !== 'dia';
  // Meses futuros do seletor no contexto da lista (pessoal, casal ou os dois).
  const maxMonth = useMaxSelectableMonth(
    context === 'household' && household
      ? { context: 'household', householdId: household.id }
      : { context: context === 'all' ? 'all' : 'personal' },
  );

  const txList = useInfiniteQuery({
    ...transactionsInfiniteOptions(filters, PAGE_SIZE),
    enabled: !byPurchase,
    // Troca de filtro: a lista anterior fica (apagada) até a nova chegar — sem piscar skeleton.
    placeholderData: keepPreviousData,
  });
  // "Por compra": uma linha por compra, agregada pela API (sem uma requisição por compra).
  const purchaseFilters = {
    context: filters.context,
    ...(filters.householdId ? { householdId: filters.householdId } : {}),
    ...(filters.from ? { from: filters.from } : {}),
    ...(filters.to ? { to: filters.to } : {}),
    ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
    ...(filters.type ? { type: filters.type } : {}),
    ...(filters.paymentMethod ? { paymentMethod: filters.paymentMethod } : {}),
    ...(filters.bank ? { bank: filters.bank } : {}),
    ...(filters.q ? { q: filters.q } : {}),
  };
  const purchases = useInfiniteQuery({
    ...installmentPurchasesInfiniteOptions(purchaseFilters, PAGE_SIZE),
    enabled: byPurchase,
    placeholderData: keepPreviousData,
  });
  const items = txList.data?.pages.flatMap((p) => p.items) ?? [];
  const purchaseItems = purchases.data?.pages.flatMap((p) => p.items) ?? [];
  const firstPurchasePage = purchases.data?.pages[0];
  const list = byPurchase
    ? {
        isPending: purchases.isPending,
        isStale: purchases.isPlaceholderData,
        isError: purchases.isError,
        error: purchases.error,
        isFetching: purchases.isFetching,
        hasNextPage: purchases.hasNextPage,
        isFetchingNextPage: purchases.isFetchingNextPage,
        count: purchaseItems.length,
        refetch: () => purchases.refetch(),
        fetchNextPage: () => purchases.fetchNextPage(),
      }
    : {
        isPending: txList.isPending,
        isStale: txList.isPlaceholderData,
        isError: txList.isError,
        error: txList.error,
        isFetching: txList.isFetching,
        hasNextPage: txList.hasNextPage,
        isFetchingNextPage: txList.isFetchingNextPage,
        count: items.length,
        refetch: () => txList.refetch(),
        fetchNextPage: () => txList.fetchNextPage(),
      };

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
        banco: undefined,
        q: undefined,
        parcelados: undefined,
        ver: undefined,
        recorrente: undefined,
      }),
    });
  };
  // "Ver lançamentos" de um recorrente: o nome dele no aviso do topo (a lista vem filtrada pela API).
  const fromRecurring = useQuery({
    ...recurringQueryOptions(search.recorrente ?? ''),
    enabled: Boolean(search.recorrente),
  });

  // Lista apagada enquanto a nova não chega: por clique (filtro), apaga com desfoque na hora; pela
  // busca digitada, só um pouco (sem desfoque) e depois de ~150ms — digitar não pisca a lista.
  const filtersButQ = JSON.stringify({ ...filters, q: undefined, byPurchase });
  const [settledFilters, setSettledFilters] = useState(filtersButQ);
  if (!list.isStale && settledFilters !== filtersButQ) setSettledFilters(filtersButQ);
  const staleKind = filtersButQ === settledFilters ? 'search' : 'filter';

  const contextLabel =
    context === 'all' ? 'Pessoal e casal' : context === 'household' ? 'Casal' : 'Pessoal';
  // Frase do topo: o mês escolhido (ou o corrente, com "todo o período"), do resumo da API.
  const ledeMonth = search.mes ?? monthOf(today);
  const summary = useQuery({
    ...summaryQueryOptions(
      context === 'household' && household
        ? { kind: 'household', householdId: household.id }
        : PERSONAL_CONTEXT,
      ledeMonth,
    ),
    enabled: context !== 'all',
  });
  const lede =
    context === 'all' ? (
      'Os seus lançamentos pessoais e as despesas do casal, numa lista só.'
    ) : summary.data ? (
      monthLede(summary.data, context === 'household', !search.mes)
    ) : summary.isError ? (
      context === 'household' ? (
        'Despesas do casal, com quem pagou cada uma.'
      ) : (
        'Tudo o que você lançou, do mais recente ao mais antigo.'
      )
    ) : (
      <LoadingStatus
        as="span"
        label="Carregando o resumo do mês…"
        className="inline-block w-full max-w-md"
      >
        <Skeleton className="h-5 w-full" />
      </LoadingStatus>
    );
  const noResults = !list.isPending && !list.isError && list.count === 0;
  const show: Show = search.parcelados
    ? 'parcelados'
    : search.tipo === 'despesa'
      ? 'despesas'
      : search.tipo === 'receita'
        ? 'receitas'
        : 'todos';

  // Celular e tablet: os filtros vão para a folha "Filtros (n)" (auditoria M8, decidido em
  // 2026-11-29). n = filtros da folha com valor (a busca fica à vista e não conta).
  const desktop = useMediaQuery(DESKTOP_QUERY, true);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const activeFilterCount = [
    search.mes,
    search.categoria,
    search.pagamento,
    banco,
    search.contexto === 'todos' ? search.contexto : undefined,
  ].filter(Boolean).length;
  const clearSheetFilters = () => {
    void navigate({
      search: (prev) => ({
        ...prev,
        mes: undefined,
        categoria: undefined,
        pagamento: undefined,
        banco: undefined,
        contexto: undefined,
      }),
    });
  };
  const filterFields = (
    <>
      <MonthSelect
        label="Período"
        labelHidden={false}
        allowAll
        value={search.mes ?? ALL_MONTHS}
        currentMonth={monthOf(today)}
        maxMonth={maxMonth}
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
        // Celular: com o Banco, a Categoria ocupa a linha e Pagamento | Banco ficam lado a lado.
        className={showBank ? 'col-span-2 tablet:col-span-1' : undefined}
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
      {showBank ? (
        <Select
          label="Banco"
          options={[
            { value: ALL, label: 'Todos' },
            ...BANKS.map((b) => ({ value: bankUrlValue(b), label: BANK_LABEL[b] })),
            { separator: 'sem-banco' },
            { value: bankUrlValue(null), label: BANK_NONE_LABEL },
          ]}
          value={banco ?? ALL}
          onValueChange={(v) => {
            setFilter({ banco: BANK_URL_VALUES.find((b) => b === v) });
          }}
        />
      ) : null}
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
                // O casal não tem banco: o filtro sai junto.
                ...(v === 'casal' ? { banco: undefined } : {}),
                contexto: v === 'todos' ? 'todos' : undefined,
                ...(v === 'pessoal' || v === 'casal' ? { escopo: v } : {}),
              }),
            });
          }}
          className="col-span-2 tablet:col-span-1"
        />
      ) : null}
    </>
  );

  return (
    <LoadingRegion label="Carregando lançamentos…">
      <title>Lançamentos · Finanças</title>
      <PageTitle
        mobileBetween={<MobileLaunchesHeader scopeTabs={<MobileScopeTabs />} />}
        overline={`${search.mes ? formatMonthTitle(search.mes) : 'Todo o período'} · ${contextLabel}`}
        title="Lançamentos"
        lead={lede}
        aside={
          <SegmentedFilter
            label="Mostrar"
            options={SHOW_OPTIONS}
            value={show}
            onValueChange={(v) => {
              setFilter({
                tipo: v === 'despesas' ? 'despesa' : v === 'receitas' ? 'receita' : undefined,
                parcelados: v === 'parcelados' ? true : undefined,
                ver: undefined,
              });
            }}
            className="w-full tablet:w-auto"
          />
        }
      />

      <LaunchesTabs placement="desktop" className="-mt-4" />

      {search.recorrente ? (
        <div
          data-recurring-filter=""
          className="-mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 border-l-(length:--size-rule-width) border-accent py-1 pl-3 text-body text-text desktop:-mt-4"
        >
          <Repeat aria-hidden="true" className="size-4 shrink-0 text-accent" />
          <span className="min-w-0 break-words">
            Gerados por{' '}
            <strong className="font-semibold">
              {fromRecurring.data?.description ?? 'um recorrente'}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            className={cn(textLinkClass, 'cursor-pointer')}
            onClick={() => {
              setFilter({ recorrente: undefined });
            }}
          >
            Limpar
          </button>
        </div>
      ) : null}

      <div
        role="search"
        aria-label="Filtrar lançamentos"
        className={cn(
          '-mt-2 grid items-end gap-3 desktop:-mt-4',
          !desktop
            ? // Celular e tablet (auditoria M8): só a busca e o botão "Filtros (n)"; o resto na folha.
              'grid-cols-[minmax(0,1fr)_auto]'
            : // Busca + 5 filtros (com Banco e Contexto) ou busca + 4.
              showBank && household
              ? 'grid-cols-[minmax(0,1.4fr)_repeat(5,minmax(0,1fr))]'
              : 'grid-cols-[minmax(0,1.5fr)_repeat(4,minmax(0,1fr))]',
        )}
      >
        <div className="relative min-w-0">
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
            // Ao lado do botão "Filtros (n)" o texto inteiro não cabia no 360.
            placeholder={desktop ? 'Buscar na descrição' : 'Buscar'}
            autoComplete="off"
            className={cn(inputClass, 'pl-9')}
          />
        </div>
        {desktop ? (
          filterFields
        ) : (
          <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
            <SheetTrigger asChild>
              <Button variant="secondary" size="lg" icon={<SlidersHorizontal aria-hidden="true" />}>
                {activeFilterCount > 0 ? `Filtros (${String(activeFilterCount)})` : 'Filtros'}
              </Button>
            </SheetTrigger>
            <SheetContent aria-describedby={undefined}>
              <SheetHeader>
                <SheetTitle>Filtros</SheetTitle>
              </SheetHeader>
              {/* Cada mudança já vale (a URL e a lista acompanham por trás da folha). */}
              <div className="flex flex-col gap-4 px-4 pb-4">{filterFields}</div>
              <div className="flex items-center gap-2 hairline-t px-4 pt-3 pb-4">
                {activeFilterCount > 0 ? (
                  <Button variant="ghost" size="lg" onClick={clearSheetFilters}>
                    Limpar
                  </Button>
                ) : null}
                <SheetClose asChild>
                  <Button size="lg" className="flex-1">
                    Ver lançamentos
                  </Button>
                </SheetClose>
              </div>
            </SheetContent>
          </Sheet>
        )}
        {(hasFilters && !noResults) || search.parcelados ? (
          <div className="col-span-full flex flex-wrap items-center gap-x-2 gap-y-3">
            {/* Sem resultado, o "Limpar filtros" é só o do estado vazio (um botão, não dois). */}
            {hasFilters && !noResults ? (
              <Button
                variant="ghost"
                size="sm"
                icon={<X aria-hidden="true" />}
                onClick={clearFilters}
              >
                Limpar filtros
              </Button>
            ) : null}
            {search.parcelados ? (
              <SegmentedFilter
                label="Agrupar por"
                options={[
                  { value: 'compra', label: 'Por compra' },
                  { value: 'dia', label: 'Por dia' },
                ]}
                value={byPurchase ? 'compra' : 'dia'}
                onValueChange={(v) => {
                  setFilter({ ver: v === 'dia' ? 'dia' : undefined });
                }}
                className="tablet:ml-auto"
              />
            ) : null}
          </div>
        ) : null}
      </div>

      <div
        aria-live="polite"
        aria-busy={list.isFetching || undefined}
        data-list-swap=""
        data-stale={list.isStale ? staleKind : undefined}
        className="-mt-2 flex flex-col rule-t desktop:-mt-4"
      >
        {list.isPending ? (
          <ListSkeleton />
        ) : list.isError ? (
          <LoadError
            size="page"
            message="Não foi possível carregar os lançamentos."
            detail={errorMessage(list.error)}
            onRetry={() => void list.refetch()}
          />
        ) : list.count === 0 ? (
          hasFilters ? (
            <EmptyState
              title={
                search.parcelados
                  ? 'Nenhuma compra parcelada com esses filtros'
                  : 'Nada encontrado com esses filtros'
              }
              description={
                search.parcelados
                  ? 'Compras lançadas “em 10x” aparecem aqui. Tente outro período ou limpe os filtros.'
                  : 'Tente outro período, outra categoria ou um termo diferente.'
              }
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
              {list.count} {byPurchase ? 'compras carregadas' : 'lançamentos carregados'}
              {list.hasNextPage ? ', há mais' : ''}.
            </p>
            {byPurchase ? (
              <PurchaseList
                items={purchaseItems}
                purchaseCount={firstPurchasePage?.purchaseCount}
                remainingCentsTotal={firstPurchasePage?.remainingCentsTotal}
                month={search.mes}
                showContext={context === 'all'}
                onOpen={(groupId, transactionId) => {
                  void navigate({
                    resetScroll: false,
                    search: (prev) => ({ ...prev, compra: groupId, parcela: transactionId }),
                  });
                }}
              />
            ) : (
              <TransactionList
                items={items}
                today={today}
                members={household?.members ?? []}
                hasMore={list.hasNextPage}
                showNoBank={banco === 'sem'}
                upcomingOpen={search.proximos === 'aberto'}
                typeFilter={
                  search.tipo === 'despesa'
                    ? 'expense'
                    : search.tipo === 'receita'
                      ? 'income'
                      : undefined
                }
                showContext={context === 'all'}
                onOpen={(t) => {
                  void navigate({
                    resetScroll: false,
                    search: (prev) => ({ ...prev, lancamento: t.id }),
                  });
                }}
              />
            )}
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
    </LoadingRegion>
  );
}

export const Route = createLazyRoute('/_autenticado/lancamentos')({
  component: TransactionsPage,
});
