import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useBlocker } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast, useToastStore } from '@/components/ui/toast';
import { dashboardLayoutQueryOptions, saveDashboardLayout } from '@/lib/api/dashboard-layout';
import type { WidgetSize } from '@repo/shared';
import {
  defaultLayout,
  describeChanges,
  diffLayout,
  hide as hideItem,
  moveBy,
  moveTo as moveItemTo,
  normalizeLayout,
  positionOf,
  sameLayout,
  setSize,
  show as showItem,
  toDashboardLayout,
  visibleItems,
  type BlockMeta,
  type LayoutItem,
} from '@/lib/dashboard-layout/layout';
import type { FinanceContext } from '@/lib/finance-context';

/** Controle que recebe o foco depois de uma ação (para não perder o lugar de quem usa teclado). */
export type FocusControl = 'handle' | 'up' | 'down' | 'hide' | 'show';

type FocusTarget =
  | { kind: 'block'; id: string; control: FocusControl }
  | { kind: 'edit-button' }
  | { kind: 'heading' };

export const RESTORE_UNDO_MS = 10_000;

export interface DashboardEditorOptions<Id extends string> {
  ctx: FinanceContext;
  catalog: readonly BlockMeta<Id>[];
  /** "pessoal" | "do casal" — usado em "Modo edição do painel …". */
  scopeLabel: string;
}

/**
 * Estado do modo "Editar painel": o layout salvo (servidor) e um **rascunho** local. Nada vai
 * para o servidor antes de "Salvar painel"; Cancelar/sair com mudanças pede confirmação.
 */
export function useDashboardEditor<Id extends string>({
  ctx,
  catalog,
  scopeLabel,
}: DashboardEditorOptions<Id>) {
  const queryClient = useQueryClient();
  const query = useQuery(dashboardLayoutQueryOptions(ctx));
  const saved = useMemo(
    () => normalizeLayout(query.isError ? null : query.data?.layout, catalog),
    [query.data, query.isError, catalog],
  );
  const metaById = useMemo(
    () => new Map<string, BlockMeta<Id>>(catalog.map((b) => [b.id, b])),
    [catalog],
  );
  // Blocos que entraram depois do último salvamento (Fase 7, ADR 0025): selo "Novo" até salvar
  // o painel ou dispensar o aviso. Só ids do catálogo deste contexto.
  const newIds = useMemo(() => {
    const ids = query.isError ? [] : (query.data?.newWidgetIds ?? []);
    return new Set<Id>(catalog.filter((b) => ids.includes(b.id)).map((b) => b.id));
  }, [query.data, query.isError, catalog]);

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<LayoutItem<Id>[]>(saved);
  const [announcement, setAnnouncement] = useState('');
  const [lastMoved, setLastMoved] = useState<Id | null>(null);
  const [grabbed, setGrabbed] = useState<{ id: Id; origin: LayoutItem<Id>[] } | null>(null);
  const [discard, setDiscard] = useState<{ text: string; onDiscard: () => void } | null>(null);

  const editButtonRef = useRef<HTMLButtonElement | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const restoreToast = useRef<number | null>(null);
  const pendingFocus = useRef<FocusTarget | null>(null);
  const setFocusTarget = (target: FocusTarget) => {
    pendingFocus.current = target;
  };
  const editingRef = useRef(editing);
  useEffect(() => {
    editingRef.current = editing;
  });

  const items = editing ? draft : saved;
  const dirty = editing && !sameLayout(draft, saved);

  const title = useCallback((id: Id) => metaById.get(id)?.title ?? id, [metaById]);

  const announce = useCallback((message: string) => {
    // Troca o texto mesmo se repetido (leitores de tela só anunciam mudanças).
    setAnnouncement((prev) => (prev === message ? `${message} ` : message));
  }, []);

  const dismissRestoreToast = () => {
    if (restoreToast.current !== null) {
      useToastStore.getState().dismiss(restoreToast.current);
      restoreToast.current = null;
    }
  };

  const exit = () => {
    dismissRestoreToast();
    setEditing(false);
    setGrabbed(null);
    setLastMoved(null);
    setFocusTarget({ kind: 'edit-button' });
  };

  const save = useMutation({
    mutationFn: (next: LayoutItem<Id>[]) => saveDashboardLayout(ctx, toDashboardLayout(next)),
    onSuccess: (response) => {
      queryClient.setQueryData(dashboardLayoutQueryOptions(ctx).queryKey, response);
      exit();
      toast({ tone: 'success', title: 'Painel salvo.' });
    },
  });

  /** "Entendi": grava o layout como está (com os blocos novos) — o selo some, nada muda. */
  const dismiss = useMutation({
    mutationFn: () => saveDashboardLayout(ctx, toDashboardLayout(saved)),
    onSuccess: (response) => {
      queryClient.setQueryData(dashboardLayoutQueryOptions(ctx).queryKey, response);
    },
    onError: () => {
      toast({ tone: 'error', title: 'Não deu para guardar agora. Tente de novo.' });
    },
  });

  // Foco depois das ações (o React pode recriar/mover o nó; procura pelo atributo).
  useEffect(() => {
    const focusTarget = pendingFocus.current;
    if (!focusTarget) return;
    pendingFocus.current = null;
    const root = document;
    let el: HTMLElement | null;
    if (focusTarget.kind === 'edit-button') el = editButtonRef.current;
    else if (focusTarget.kind === 'heading') el = headingRef.current;
    else {
      el = null;
      // Desktop e celular têm controles diferentes; vale o primeiro que existir e estiver ativo.
      const order: FocusControl[] = [focusTarget.control, 'up', 'down', 'hide', 'handle'];
      for (const control of order) {
        el =
          Array.from(
            root.querySelectorAll<HTMLElement>(
              `[data-editor-focus="${focusTarget.id}:${control}"]`,
            ),
          ).find((c) => !c.closest('[inert]') && !c.hasAttribute('disabled')) ?? null;
        if (el) break;
      }
    }
    el?.focus();
  });

  // Sair da página (ou trocar Pessoal/Casal) com mudanças: confirmar antes.
  const blocker = useBlocker({
    shouldBlockFn: () => dirty,
    enableBeforeUnload: () => dirty,
    withResolver: true,
  });

  const changesText = () =>
    `${describeChanges(diffLayout(saved, draft))} Se sair agora, o painel volta a ser como estava.`;

  const position = (list: readonly LayoutItem<Id>[], id: Id) => positionOf(list, id) + 1;
  const total = (list: readonly LayoutItem<Id>[]) => visibleItems(list).length;

  const editor = {
    ctx,
    catalog,
    metaById,
    status: query.isPending ? ('loading' as const) : ('ready' as const),
    saved,
    items,
    newIds,
    dismissingNew: dismiss.isPending,
    /** Dispensa o selo "Novo" (salva o layout atual, já com os blocos novos no fim). */
    dismissNew: () => {
      if (dismiss.isPending || newIds.size === 0) return;
      dismiss.mutate();
    },
    editing,
    dirty,
    saving: save.isPending,
    saveError: save.isError,
    announcement,
    lastMoved,
    grabbed: grabbed?.id ?? null,
    title,
    announce,

    start: () => {
      if (editing) return;
      setDraft(saved);
      save.reset();
      setEditing(true);
      setLastMoved(null);
      announce(`Modo edição do painel ${scopeLabel}.`);
      setFocusTarget({ kind: 'heading' });
    },

    /** "Cancelar": sem mudanças sai direto; com mudanças pergunta. */
    cancel: () => {
      if (save.isPending) return;
      if (!dirty) {
        exit();
        return;
      }
      setDiscard({
        text: changesText(),
        onDiscard: () => {
          setDraft(saved);
          exit();
        },
      });
    },

    /**
     * Sem mudanças, "Salvar" só fecha a edição (sem chamar o servidor) — a não ser que haja
     * blocos novos: salvar grava-os no layout e o selo "Novo" some (ADR 0025).
     */
    save: () => {
      if (save.isPending) return;
      if (!dirty && newIds.size === 0) {
        exit();
        return;
      }
      save.mutate(draft);
    },

    move: (id: Id, delta: -1 | 1, control: FocusControl = delta < 0 ? 'up' : 'down') => {
      const next = moveBy(draft, id, delta);
      setDraft(next);
      setLastMoved(id);
      const n = position(next, id);
      announce(
        `${title(id)} ${delta < 0 ? 'subiu' : 'desceu'} para a posição ${String(n)} de ${String(total(next))}.`,
      );
      setFocusTarget({ kind: 'block', id, control });
    },

    /** Arrastar e soltar (ponteiro/toque). */
    moveTo: (id: Id, index: number) => {
      const next = moveItemTo(draft, id, index);
      setDraft(next);
      setLastMoved(id);
      announce(
        `${title(id)} solto na posição ${String(position(next, id))} de ${String(total(next))}.`,
      );
    },

    // ─── Teclado na alça: Espaço pega, setas movem, Espaço solta, Esc desfaz ─────────────
    grab: (id: Id) => {
      setGrabbed({ id, origin: draft });
      announce(
        `${title(id)} pego. Posição ${String(position(draft, id))} de ${String(total(draft))}. Use as setas para mover, Espaço para soltar e Esc para cancelar.`,
      );
    },
    nudge: (id: Id, delta: -1 | 1) => {
      const next = moveBy(draft, id, delta);
      setDraft(next);
      setLastMoved(id);
      announce(
        `${title(id)}, movido para a posição ${String(position(next, id))} de ${String(total(next))}. Espaço solta, Esc cancela.`,
      );
      setFocusTarget({ kind: 'block', id, control: 'handle' });
    },
    drop: (id: Id) => {
      setGrabbed(null);
      announce(
        `${title(id)} solto na posição ${String(position(draft, id))} de ${String(total(draft))}.`,
      );
    },
    cancelGrab: (id: Id) => {
      const origin = grabbed?.origin ?? draft;
      setDraft(origin);
      setGrabbed(null);
      announce(
        `Movimento cancelado. ${title(id)} voltou para a posição ${String(position(origin, id))} de ${String(total(origin))}.`,
      );
      setFocusTarget({ kind: 'block', id, control: 'handle' });
    },

    hide: (id: Id) => {
      const visible = visibleItems(draft);
      const index = visible.findIndex((i) => i.id === id);
      const neighbor = visible[index + 1] ?? visible[index - 1];
      setDraft(hideItem(draft, id));
      announce(`${title(id)} oculto. Ele está em Blocos ocultos.`);
      // Sem vizinho (era o último visível): o foco vai para "Mostrar {bloco}" na gaveta.
      setFocusTarget(
        neighbor
          ? { kind: 'block', id: neighbor.id, control: 'handle' }
          : { kind: 'block', id, control: 'show' },
      );
    },

    show: (id: Id) => {
      const next = showItem(draft, id);
      setDraft(next);
      setLastMoved(id);
      announce(
        `${title(id)} voltou ao painel, na posição ${String(position(next, id))} de ${String(total(next))}.`,
      );
      setFocusTarget({ kind: 'block', id, control: 'handle' });
    },

    resize: (id: Id, size: WidgetSize, label: string) => {
      setDraft(setSize(draft, id, size));
      announce(`${title(id)}: largura ${label}.`);
    },

    /** Sem confirmação: troca o rascunho pelo padrão e oferece "Desfazer" por 10 s. */
    restoreDefault: () => {
      const previous = draft;
      setDraft(defaultLayout(catalog));
      setLastMoved(null);
      announce('Painel voltou ao padrão.');
      dismissRestoreToast();
      restoreToast.current = toast({
        title: 'Painel voltou ao padrão.',
        duration: RESTORE_UNDO_MS,
        action: {
          label: 'Desfazer',
          altText: 'Para desfazer, use Cancelar na barra de edição.',
          onClick: () => {
            if (!editingRef.current) return;
            setDraft(previous);
            announce('Painel voltou a ser como estava antes de restaurar.');
          },
        },
      });
    },

    // ─── Confirmação de descarte (Cancelar ou sair da página) ─────────────────────────────
    discard:
      blocker.status === 'blocked'
        ? {
            text: changesText(),
            onDiscard: () => {
              setDraft(saved);
              exit();
              blocker.proceed();
            },
            onStay: () => {
              blocker.reset();
            },
          }
        : discard
          ? {
              ...discard,
              onStay: () => {
                setDiscard(null);
              },
            }
          : null,
    closeDiscard: () => {
      setDiscard(null);
    },
  };

  // Refs ficam fora do objeto `editor` (que é lido durante a renderização).
  return { editor, headingRef, editButtonRef };
}

export type DashboardEditor<Id extends string> = ReturnType<
  typeof useDashboardEditor<Id>
>['editor'];
