import type { BudgetDto, CategoryDto } from '@repo/shared';
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { createLazyRoute, getRouteApi, Link } from '@tanstack/react-router';
import { Pencil, RotateCw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { MobileScopeTabs, useScope } from '@/app/layouts/app-shell';
import { MonthSelect } from '@/components/layout/month-select';
import { PageTitle } from '@/components/layout/page-title';
import { BudgetProgress } from '@/components/ui/budget-progress';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { CategoryTag } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { FormAlert } from '@/components/ui/form-alert';
import { IconButton } from '@/components/ui/icon-button';
import { MoneyText } from '@/components/ui/money-text';
import { SectionBlock } from '@/components/ui/section-header';
import { Skeleton } from '@/components/ui/skeleton';
import { TextField } from '@/components/ui/text-field';
import { textLinkClass } from '@/components/ui/text-link';
import { toast } from '@/components/ui/toast';
import { categoryMarks, markOf, type CategoryMark } from '@/lib/category-marks';
import {
  budgetKeys,
  budgetsQueryOptions,
  budgetVsActualQueryOptions,
  deleteBudget,
  setBudget,
} from '@/lib/api/budgets';
import { categoriesOfKind, categoriesQueryOptions } from '@/lib/api/categories';
import { queryRoots } from '@/lib/api/keys';
import { errorMessage, fieldErrorsFromProblem } from '@/lib/api-client';
import { contextBody, contextFor, contextKey, type FinanceContext } from '@/lib/finance-context';
import {
  civilDateOf,
  formatMoney,
  formatMoneyInput,
  formatMonthTitle,
  monthOf,
  parseMoneyInput,
} from '@/lib/format';
import { meQueryOptions } from '@/lib/session';

const route = getRouteApi('/_autenticado/orcamentos');

function capitalize(s: string): string {
  return s.charAt(0).toLocaleUpperCase('pt-BR') + s.slice(1);
}

/** Linha de uma categoria: progresso (se houver orçamento) + definir/editar/remover. */
function BudgetRow({
  category,
  budget,
  progress,
  ctx,
  month,
  mark,
}: {
  /** Marca na lista "Sem orçamento" (vazada se repetiria cor — §16). */
  mark?: CategoryMark;
  category: CategoryDto;
  budget: BudgetDto | undefined;
  progress:
    | {
        spentCents: number;
        ratio: number;
        remainingCents: number;
        status: 'ok' | 'warning' | 'over';
      }
    | undefined;
  ctx: FinanceContext;
  month: string;
}) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [confirmRemove, setConfirmRemove] = useState(false);
  const listKey = budgetKeys.list(ctx, month);

  const save = useMutation({
    mutationFn: (amountCents: number) =>
      setBudget({ ...contextBody(ctx), categoryId: category.id, month, amountCents }),
    onMutate: async (amountCents) => {
      await queryClient.cancelQueries({ queryKey: listKey });
      const previous = queryClient.getQueryData<BudgetDto[]>(listKey);
      const optimistic: BudgetDto = budget
        ? { ...budget, amountCents }
        : {
            id: `otimista-${category.id}`,
            context: ctx.kind,
            householdId: ctx.kind === 'household' ? ctx.householdId : null,
            month,
            category: {
              id: category.id,
              name: category.name,
              kind: category.kind,
              systemKey: category.systemKey,
              colorIndex: category.colorIndex,
              customColor: category.customColor,
            },
            amountCents,
          };
      queryClient.setQueryData<BudgetDto[]>(listKey, (list) => [
        ...(list ?? []).filter((b) => b.category.id !== category.id),
        optimistic,
      ]);
      return { previous };
    },
    onError: (_e, _v, context) => {
      queryClient.setQueryData(listKey, context?.previous);
    },
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryRoots.budgets }),
        queryClient.invalidateQueries({ queryKey: budgetKeys.vsActual(ctx, month) }),
      ]);
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteBudget(id),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: listKey });
      const previous = queryClient.getQueryData<BudgetDto[]>(listKey);
      queryClient.setQueryData<BudgetDto[]>(listKey, (list) => list?.filter((b) => b.id !== id));
      return { previous };
    },
    onError: (e, _v, context) => {
      queryClient.setQueryData(listKey, context?.previous);
      toast({ tone: 'error', title: 'Não foi possível remover', description: errorMessage(e) });
    },
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryRoots.budgets }),
        queryClient.invalidateQueries({ queryKey: budgetKeys.vsActual(ctx, month) }),
      ]);
    },
  });

  const startEdit = () => {
    setValue(budget ? formatMoneyInput(budget.amountCents) : '');
    setError(undefined);
    setEditing(true);
  };

  const submit = async () => {
    const cents = parseMoneyInput(value);
    if (cents === null || cents <= 0) {
      setError('Digite um valor maior que zero, como 700,00.');
      return;
    }
    try {
      await save.mutateAsync(cents);
      setEditing(false);
      toast({
        tone: 'success',
        title: `Orçamento de ${category.name} salvo`,
        description: formatMoney(cents),
      });
    } catch (e) {
      const [first] = fieldErrorsFromProblem(e, ['amountCents'] as const);
      setError(first?.message ?? errorMessage(e));
    }
  };

  return (
    <li className="flex flex-col gap-3 py-3 hairline-b">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          {budget && progress ? (
            <BudgetProgress
              label={category.name}
              spentCents={progress.spentCents}
              budgetCents={budget.amountCents}
              ratio={progress.ratio}
              remainingCents={progress.remainingCents}
              status={progress.status}
            />
          ) : budget ? (
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-medium text-text">{category.name}</span>
              <MoneyText cents={budget.amountCents} className="text-body-sm text-text" />
            </div>
          ) : (
            <div className="flex items-baseline justify-between gap-3">
              <CategoryTag
                name={category.name}
                color={mark ?? 'other'}
                className="text-body text-text"
              />
            </div>
          )}
        </div>
        {!editing ? (
          <div className="flex shrink-0 items-center gap-1">
            {budget ? (
              <>
                <IconButton
                  label={`Editar orçamento de ${category.name}`}
                  icon={<Pencil />}
                  onClick={startEdit}
                />
                <IconButton
                  label={`Remover orçamento de ${category.name}`}
                  icon={<Trash2 />}
                  onClick={() => {
                    setConfirmRemove(true);
                  }}
                />
              </>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                aria-label={`Definir orçamento de ${category.name}`}
                onClick={startEdit}
              >
                Definir
              </Button>
            )}
          </div>
        ) : null}
      </div>
      {editing ? (
        <form
          noValidate
          className="flex flex-col gap-2 tablet:flex-row tablet:items-start"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <TextField
            label={`Orçamento de ${category.name}`}
            leading="R$"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0,00"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
            }}
            error={error}
            // eslint-disable-next-line jsx-a11y/no-autofocus -- o usuário acabou de pedir para editar este valor
            autoFocus
            className="tablet:max-w-56"
          />
          <div className="flex gap-2 tablet:mt-6">
            <Button type="submit" size="lg" loading={save.isPending}>
              Salvar
            </Button>
            <Button
              variant="secondary"
              size="lg"
              onClick={() => {
                setEditing(false);
              }}
            >
              Cancelar
            </Button>
          </div>
        </form>
      ) : null}
      <ConfirmDialog
        open={confirmRemove}
        onOpenChange={setConfirmRemove}
        title={`Remover o orçamento de ${category.name}?`}
        description={`Só o limite de ${formatMonthTitle(month)} é removido; os lançamentos continuam.`}
        confirmLabel="Remover"
        onConfirm={() => {
          if (budget) remove.mutate(budget.id);
          setConfirmRemove(false);
        }}
      />
    </li>
  );
}

/** Orçamentos: um limite por categoria de despesa no mês (definir, editar, remover). */
export function BudgetsPage() {
  const { data: me } = useSuspenseQuery(meQueryOptions);
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const { scope } = useScope();
  const ctx = contextFor(me, scope);
  const currentMonth = monthOf(civilDateOf(new Date()));
  const month = search.mes ?? currentMonth;

  const categories = useQuery(categoriesQueryOptions(ctx));
  const budgets = useQuery(budgetsQueryOptions(ctx, month));
  const vsActual = useQuery(budgetVsActualQueryOptions(ctx, month));

  const expenseCats = categoriesOfKind(categories.data ?? [], 'expense');
  const budgetByCat = new Map((budgets.data ?? []).map((b) => [b.category.id, b]));
  const progressByCat = new Map((vsActual.data?.items ?? []).map((i) => [i.category.id, i]));
  const budgeted = expenseCats.filter((c) => budgetByCat.has(c.id));
  const others = expenseCats.filter((c) => !budgetByCat.has(c.id));
  const othersMarks = categoryMarks(others);
  const pending = categories.isPending || budgets.isPending;
  const failed = categories.isError || budgets.isError;
  const label = ctx.kind === 'household' ? 'Casal' : 'Pessoal';

  return (
    <>
      <title>Orçamentos · Finanças</title>
      <PageTitle
        overline={`${capitalize(formatMonthTitle(month))} · ${label}`}
        title="Orçamentos"
        lead="Um limite por categoria de despesa no mês. A barra muda de cor perto do limite (80%) e quando passa dele."
        aside={
          <MonthSelect
            value={month}
            currentMonth={currentMonth}
            onValueChange={(mes) => {
              void navigate({
                search: (prev) => ({ ...prev, mes: mes === currentMonth ? undefined : mes }),
              });
            }}
          />
        }
      />
      <MobileScopeTabs />

      {vsActual.data && vsActual.data.items.length > 0 ? (
        <p className="text-lead text-text">
          <strong className="font-semibold">{formatMoney(vsActual.data.totals.spentCents)}</strong>{' '}
          gastos de{' '}
          <strong className="font-semibold">{formatMoney(vsActual.data.totals.budgetCents)}</strong>{' '}
          orçados nas categorias com limite.
        </p>
      ) : null}

      {pending ? (
        <div role="status" className="flex flex-col gap-4">
          <span className="sr-only">Carregando orçamentos…</span>
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : failed ? (
        <div className="flex flex-col items-start gap-3">
          <FormAlert tone="error" title="Não foi possível carregar os orçamentos">
            {errorMessage(categories.error ?? budgets.error)}
          </FormAlert>
          <Button
            variant="secondary"
            icon={<RotateCw aria-hidden="true" />}
            onClick={() => {
              void categories.refetch();
              void budgets.refetch();
            }}
          >
            Tentar de novo
          </Button>
        </div>
      ) : expenseCats.length === 0 ? (
        <EmptyState
          title="Nenhuma categoria de despesa"
          description="Crie uma categoria para definir quanto quer gastar nela."
          action={
            <Button asChild variant="secondary">
              <Link to="/categorias">Ir para Categorias</Link>
            </Button>
          }
        />
      ) : (
        <div className="grid gap-8 desktop:grid-cols-2 desktop:gap-12">
          <SectionBlock
            title="Com orçamento"
            subtitle={
              budgeted.length === 0
                ? 'Nenhum limite definido no mês'
                : `${String(budgeted.length)} ${budgeted.length === 1 ? 'categoria' : 'categorias'}`
            }
          >
            {budgeted.length === 0 ? (
              <p className="text-body text-text-subtle">
                Escolha uma categoria ao lado e toque em “Definir”. Dica: comece pelas que mais
                pesam em{' '}
                <Link to="/" search={{ mes: month }} className={textLinkClass}>
                  Para onde foi o dinheiro
                </Link>
                .
              </p>
            ) : (
              <ul key={contextKey(ctx)}>
                {budgeted.map((c) => {
                  const p = progressByCat.get(c.id);
                  return (
                    <BudgetRow
                      key={c.id}
                      category={c}
                      budget={budgetByCat.get(c.id)}
                      progress={
                        p
                          ? {
                              spentCents: p.spentCents,
                              ratio: p.ratio,
                              remainingCents: p.remainingCents,
                              status: p.status,
                            }
                          : undefined
                      }
                      ctx={ctx}
                      month={month}
                    />
                  );
                })}
              </ul>
            )}
          </SectionBlock>
          <SectionBlock title="Sem orçamento" subtitle="Defina um limite quando quiser acompanhar">
            {others.length === 0 ? (
              <p className="text-body text-text-subtle">
                Todas as categorias têm orçamento no mês.
              </p>
            ) : (
              <ul>
                {others.map((c) => (
                  <BudgetRow
                    mark={markOf(othersMarks, c.id)}
                    key={c.id}
                    category={c}
                    budget={undefined}
                    progress={undefined}
                    ctx={ctx}
                    month={month}
                  />
                ))}
              </ul>
            )}
          </SectionBlock>
        </div>
      )}
    </>
  );
}

export const Route = createLazyRoute('/_autenticado/orcamentos')({ component: BudgetsPage });
