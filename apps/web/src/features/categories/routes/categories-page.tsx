import type { CategoryDto, TransactionType } from '@repo/shared';
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { createLazyRoute, getRouteApi } from '@tanstack/react-router';
import { Archive, ArchiveRestore, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { MobileScopeTabs, useScope } from '@/app/layouts/app-shell';
import { PageTitle } from '@/components/layout/page-title';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { CategoryDot } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { LoadError } from '@/components/ui/load-error';
import { IconButton } from '@/components/ui/icon-button';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { SegmentedFilter } from '@/components/ui/segmented-filter';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { toast } from '@/components/ui/toast';
import {
  categoryKeys,
  categoriesOfKind,
  categoriesQueryOptions,
  CATEGORY_CONFLICT_MESSAGE,
  createCategory,
  deleteCategory,
  setCategoryArchived,
  updateCategory,
} from '@/lib/api/categories';
import { queryRoots } from '@/lib/api/keys';
import { errorMessage, isApiError } from '@/lib/api-client';
import { contextBody, contextFor } from '@/lib/finance-context';
import { ownMark } from '@/lib/category-marks';
import { meQueryOptions } from '@/lib/session';
import { cn } from '@/lib/utils';
import { CategoryForm, type CategoryFormValues } from '../components/category-form';

const route = getRouteApi('/_autenticado/categorias');

type Editing = { mode: 'create' } | { mode: 'edit'; category: CategoryDto } | null;

/** Categorias: criar, renomear/recolorir, apelidos, arquivar/desarquivar e excluir (só custom sem uso). */
export function CategoriesPage() {
  const { data: me } = useSuspenseQuery(meQueryOptions);
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const { scope } = useScope();
  const ctx = contextFor(me, scope);
  const couple = ctx.kind === 'household';
  const kind: TransactionType = couple || search.tipo !== 'receita' ? 'expense' : 'income';
  const showArchived = search.arquivadas === true;
  const queryClient = useQueryClient();
  const list = useQuery(categoriesQueryOptions(ctx, true));
  const [editing, setEditing] = useState<Editing>(null);
  const [removing, setRemoving] = useState<CategoryDto | null>(null);

  const items = categoriesOfKind(list.data ?? [], kind);
  const active = items.filter((c) => !c.archived);
  const archived = items.filter((c) => c.archived);
  const allKey = categoryKeys.list(ctx, true);

  const invalidate = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryRoots.categories }),
      queryClient.invalidateQueries({ queryKey: queryRoots.dashboard }),
    ]);

  /** Troca um item nas duas listas em cache (ativas e com arquivadas). */
  const patchCached = (id: string, patch: Partial<CategoryDto>) => {
    for (const includeArchived of [true, false]) {
      queryClient.setQueryData<CategoryDto[]>(categoryKeys.list(ctx, includeArchived), (l) =>
        l?.map((c) => (c.id === id ? { ...c, ...patch } : c)),
      );
    }
  };

  const archive = useMutation({
    mutationFn: ({ c, archived: a }: { c: CategoryDto; archived: boolean }) =>
      setCategoryArchived(c.id, a),
    onMutate: async ({ c, archived: a }) => {
      await queryClient.cancelQueries({ queryKey: queryRoots.categories });
      const previous = queryClient.getQueryData<CategoryDto[]>(allKey);
      patchCached(c.id, { archived: a });
      return { previous };
    },
    onError: (e, _v, context) => {
      queryClient.setQueryData(allKey, context?.previous);
      toast({ tone: 'error', title: 'Não foi possível alterar', description: errorMessage(e) });
    },
    onSuccess: (c) => {
      toast({
        tone: 'success',
        title: c.archived ? `${c.name} arquivada` : `${c.name} de volta`,
        description: c.archived
          ? 'Não aparece mais para lançar; o histórico continua.'
          : 'Disponível de novo para lançar.',
      });
    },
    onSettled: invalidate,
  });

  const remove = useMutation({
    mutationFn: (c: CategoryDto) => deleteCategory(c.id),
    onSuccess: (_v, c) => {
      setRemoving(null);
      toast({ tone: 'success', title: `${c.name} excluída` });
    },
    onSettled: invalidate,
  });

  const save = async (values: CategoryFormValues) => {
    if (editing?.mode === 'edit') {
      const c = editing.category;
      patchCached(c.id, values);
      try {
        await updateCategory(c.id, values);
      } catch (e) {
        patchCached(c.id, {
          name: c.name,
          colorIndex: c.colorIndex,
          customColor: c.customColor,
          aliases: c.aliases,
        });
        throw e;
      } finally {
        void invalidate();
      }
      toast({ tone: 'success', title: 'Categoria atualizada', description: values.name });
    } else {
      await createCategory({ ...contextBody(ctx), kind, ...values });
      void invalidate();
      toast({ tone: 'success', title: 'Categoria criada', description: values.name });
    }
    setEditing(null);
  };

  const row = (c: CategoryDto) => (
    <li key={c.id} className="flex items-center gap-3 py-2.5 hairline-b">
      {/* A bolinha fica na altura da 1ª linha quando o nome quebra (auditoria B10). */}
      <span className="flex min-w-0 flex-1 items-start gap-3">
        <span aria-hidden="true" className="flex h-lh shrink-0 items-center text-body">
          <CategoryDot color={ownMark(c)} className="size-3" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          {/* O nome quebra em duas linhas no celular em vez de ser cortado (parecer da Fase 4). */}
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
            <span
              className={cn(
                'min-w-0 text-body break-words',
                c.archived ? 'text-text-subtle' : 'text-text',
              )}
            >
              {c.name}
            </span>
            {c.systemKey ? <Badge>padrão</Badge> : null}
            {c.archived ? <Badge>arquivada</Badge> : null}
          </span>
          {c.aliases.length > 0 ? (
            // Celular: até 2 linhas (o `title` não funciona no toque); desktop: 1 linha.
            <span
              className="line-clamp-2 text-body-sm wrap-break-word text-text-subtle desktop:line-clamp-1"
              title={c.aliases.join(', ')}
            >
              Apelidos: {c.aliases.join(', ')}
            </span>
          ) : null}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-1">
        <IconButton
          label={`Editar ${c.name}`}
          icon={<Pencil />}
          onClick={() => {
            setEditing({ mode: 'edit', category: c });
          }}
        />
        <IconButton
          label={c.archived ? `Desarquivar ${c.name}` : `Arquivar ${c.name}`}
          icon={c.archived ? <ArchiveRestore /> : <Archive />}
          onClick={() => {
            archive.mutate({ c, archived: !c.archived });
          }}
        />
        {c.systemKey === null ? (
          <IconButton
            label={`Excluir ${c.name}`}
            icon={<Trash2 />}
            onClick={() => {
              remove.reset();
              setRemoving(c);
            }}
          />
        ) : null}
      </span>
    </li>
  );

  return (
    <>
      <title>Categorias · Finanças</title>
      <PageTitle
        mobileBetween={<MobileScopeTabs />}
        overline={`Categorias · ${couple ? 'Casal' : 'Pessoal'}`}
        title="Categorias"
        lead={
          couple
            ? 'Categorias das despesas do casal, iguais para os dois.'
            : 'Organize seus lançamentos. Arquivar esconde a categoria sem apagar o histórico.'
        }
        aside={
          <Button
            icon={<Plus aria-hidden="true" />}
            variant="secondary"
            onClick={() => {
              setEditing({ mode: 'create' });
            }}
          >
            Nova categoria
          </Button>
        }
      />

      <div className="-mt-2 flex flex-col gap-4 tablet:flex-row tablet:items-center tablet:justify-between desktop:-mt-4">
        {couple ? (
          <p className="text-body-sm text-text-subtle">O casal só tem categorias de despesa.</p>
        ) : (
          <SegmentedFilter
            label="Tipo"
            options={[
              { value: 'expense', label: 'Despesas' },
              { value: 'income', label: 'Receitas' },
            ]}
            value={kind}
            onValueChange={(v) => {
              void navigate({
                search: (prev) => ({ ...prev, tipo: v === 'income' ? 'receita' : undefined }),
              });
            }}
            className="self-start"
          />
        )}
        <Switch
          label="Mostrar arquivadas"
          checked={showArchived}
          onCheckedChange={(on) => {
            void navigate({ search: (prev) => ({ ...prev, arquivadas: on || undefined }) });
          }}
        />
      </div>

      {list.isPending ? (
        <div role="status" className="flex flex-col gap-3 rule-t pt-4">
          <span className="sr-only">Carregando categorias…</span>
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-8 w-full" />
          ))}
        </div>
      ) : list.isError ? (
        <LoadError
          message="Não foi possível carregar as categorias."
          detail={errorMessage(list.error)}
          onRetry={() => void list.refetch()}
        />
      ) : active.length === 0 && archived.length === 0 ? (
        <EmptyState
          title="Nenhuma categoria"
          description="Crie a primeira para organizar seus lançamentos."
          action={
            <Button
              icon={<Plus aria-hidden="true" />}
              onClick={() => {
                setEditing({ mode: 'create' });
              }}
            >
              Nova categoria
            </Button>
          }
        />
      ) : (
        <div className="-mt-2 grid grid-cols-1 gap-8 rule-t desktop:-mt-4 desktop:grid-cols-2 desktop:gap-12">
          <section
            aria-label={
              kind === 'expense' ? 'Categorias de despesa ativas' : 'Categorias de receita ativas'
            }
            className={showArchived ? undefined : 'desktop:col-span-2'}
          >
            {/* Sem as arquivadas ao lado, a lista ocupa as duas colunas da grade. */}
            <ul
              className={
                showArchived ? undefined : 'desktop:grid desktop:grid-cols-2 desktop:gap-x-12'
              }
            >
              {active.map(row)}
            </ul>
            {active.length === 0 ? (
              <p className="py-3 text-body text-text-subtle">Todas arquivadas.</p>
            ) : null}
          </section>
          {showArchived ? (
            <section aria-labelledby="arquivadas-titulo">
              <h2
                id="arquivadas-titulo"
                className="pt-4 pb-2 text-overline font-semibold text-text-subtle uppercase hairline-b"
              >
                Arquivadas · {archived.length}
              </h2>
              {archived.length === 0 ? (
                <p className="py-3 text-body text-text-subtle">Nenhuma categoria arquivada.</p>
              ) : (
                <ul>{archived.map(row)}</ul>
              )}
            </section>
          ) : null}
        </div>
      )}

      <ResponsiveDialog
        open={editing !== null}
        onOpenChange={(o) => {
          if (!o) setEditing(null);
        }}
        title={editing?.mode === 'edit' ? 'Editar categoria' : 'Nova categoria'}
        description={
          editing?.mode === 'edit' && editing.category.systemKey
            ? 'Categoria padrão: renomear não muda como o Claude a reconhece.'
            : kind === 'income'
              ? 'Categoria de receita.'
              : couple
                ? 'Categoria de despesa do casal.'
                : 'Categoria de despesa.'
        }
      >
        {editing ? (
          <CategoryForm
            key={editing.mode === 'edit' ? editing.category.id : 'nova'}
            initial={editing.mode === 'edit' ? editing.category : undefined}
            neighbors={active.filter(
              (c) => editing.mode !== 'edit' || c.id !== editing.category.id,
            )}
            submitLabel={editing.mode === 'edit' ? 'Salvar' : 'Criar categoria'}
            onSubmit={save}
            onCancel={() => {
              setEditing(null);
            }}
          />
        ) : null}
      </ResponsiveDialog>

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(o) => {
          if (!o) setRemoving(null);
        }}
        title={`Excluir ${removing?.name ?? 'categoria'}?`}
        description="Só dá para excluir categorias criadas por você e sem lançamentos. Se ela tiver lançamentos, arquive."
        confirmLabel="Excluir"
        loading={remove.isPending}
        error={
          remove.isError
            ? ((isApiError(remove.error)
                ? CATEGORY_CONFLICT_MESSAGE[remove.error.code]
                : undefined) ?? errorMessage(remove.error))
            : undefined
        }
        onConfirm={() => {
          if (removing) remove.mutate(removing);
        }}
      />
    </>
  );
}

export const Route = createLazyRoute('/_autenticado/categorias')({ component: CategoriesPage });
