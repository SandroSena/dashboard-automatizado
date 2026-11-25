import type { CategoryDto, TransactionType } from '@repo/shared';
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { createLazyRoute, getRouteApi } from '@tanstack/react-router';
import { Archive, ArchiveRestore, Pencil, Plus, RotateCw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { MobileScopeTabs, useScope } from '@/app/layouts/app-shell';
import { PageTitle } from '@/components/layout/page-title';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ChoiceGroup } from '@/components/ui/choice-group';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { CategoryDot } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { FormAlert } from '@/components/ui/form-alert';
import { IconButton } from '@/components/ui/icon-button';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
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
      <CategoryDot color={ownMark(c)} className="size-3" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-center gap-2">
          <span className={cn('truncate text-body', c.archived ? 'text-text-subtle' : 'text-text')}>
            {c.name}
          </span>
          {c.systemKey ? <Badge>padrão</Badge> : null}
          {c.archived ? <Badge>arquivada</Badge> : null}
        </span>
        {c.aliases.length > 0 ? (
          <span className="truncate text-body-sm text-text-subtle">
            Apelidos: {c.aliases.join(', ')}
          </span>
        ) : null}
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
      <MobileScopeTabs />

      <div className="flex flex-col gap-4 tablet:flex-row tablet:items-end tablet:justify-between">
        {couple ? (
          <p className="text-body-sm text-text-subtle">O casal só tem categorias de despesa.</p>
        ) : (
          <ChoiceGroup
            legend="Tipo"
            legendHidden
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
            className="tablet:w-72"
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
        <div role="status" className="flex flex-col gap-3">
          <span className="sr-only">Carregando categorias…</span>
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-8 w-full" />
          ))}
        </div>
      ) : list.isError ? (
        <div className="flex flex-col items-start gap-3">
          <FormAlert tone="error" title="Não foi possível carregar as categorias">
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
        <div className="grid grid-cols-1 gap-8 desktop:grid-cols-2 desktop:gap-12">
          <section
            aria-label={
              kind === 'expense' ? 'Categorias de despesa ativas' : 'Categorias de receita ativas'
            }
          >
            <ul>{active.map(row)}</ul>
            {active.length === 0 ? (
              <p className="py-3 text-body text-text-subtle">Todas arquivadas.</p>
            ) : null}
          </section>
          {showArchived ? (
            <section aria-labelledby="arquivadas-titulo">
              <h2
                id="arquivadas-titulo"
                className="pb-1.5 text-overline font-semibold text-text-subtle uppercase hairline-b"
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
