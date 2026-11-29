import {
  closestCenter,
  DndContext,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from '@dnd-kit/core';
import {
  rectSortingStrategy,
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Sparkles,
  EyeOff,
  GripVertical,
  LayoutDashboard,
  LoaderCircle,
  Lock,
  Plus,
  Undo2,
  X,
} from 'lucide-react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import {
  Fragment,
  useId,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { FormAlert } from '@/components/ui/form-alert';
import { IconButton } from '@/components/ui/icon-button';
import { SectionBadgeContext } from '@/components/ui/section-header';
import { Skeleton, LoadingStatus } from '@/components/ui/skeleton';
import { DESKTOP_QUERY, useMediaQuery, usePrefersReducedMotion } from '@/hooks/use-media-query';
import type { WidgetSize } from '@repo/shared';
import {
  hiddenItems,
  packRows,
  sizeForSpan,
  visibleItems,
  type BlockMeta,
  type GridColumns,
  type LayoutItem,
} from '@/lib/dashboard-layout/layout';
import { enter, type EnterKind } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { SizePicker } from './size-picker';
import type { DashboardEditor } from './use-dashboard-editor';

/** Faixa `tablet` dos tokens (640px = 40rem): abaixo disso a edição é a lista em tela cheia. */
export const TABLET_QUERY = '(min-width: 40rem)';

// Classes literais (o Tailwind só gera o que aparece no código).
const TABLET_SPAN: Readonly<Record<number, string>> = {
  6: 'tablet:col-span-6',
  12: 'tablet:col-span-12',
};
const DESKTOP_SPAN: Readonly<Record<number, string>> = {
  4: 'desktop:col-span-4',
  6: 'desktop:col-span-6',
  8: 'desktop:col-span-8',
  12: 'desktop:col-span-12',
};

/** Calha de 32px (48px no desktop); entre linhas 44px no celular e 64px no desktop (Fase 2 premium). */
const GRID_CLASS =
  'grid grid-cols-1 gap-x-8 gap-y-11 tablet:grid-cols-12 desktop:gap-x-12 desktop:gap-y-16';

const ordinal = (n: number) => `${String(n)}º`;

/**
 * Reordenar bloco é movimento na tela: `--motion-duration-move` + `--motion-easing-in-out`.
 * Com "menos movimento" os blocos trocam de lugar sem deslizar (duração 0).
 */
function useMotionToken(): { duration: number; easing: string } {
  const reduced = usePrefersReducedMotion();
  const [token] = useState(() => {
    if (typeof window === 'undefined') return { duration: 0, easing: 'linear' };
    const css = window.getComputedStyle(document.documentElement);
    const ms = Number.parseFloat(css.getPropertyValue('--motion-duration-move'));
    const easing = css.getPropertyValue('--motion-easing-in-out').trim();
    return { duration: Number.isFinite(ms) ? ms : 0, easing: easing || 'linear' };
  });
  return reduced ? { duration: 0, easing: token.easing } : token;
}

export interface DashboardEditTexts {
  /** "Novembro de 2026 · Pessoal · modo edição". */
  overline: string;
  /** "Editar painel" | "Editar painel do casal". */
  title: string;
  /** "Pessoal" | "Casal" (canto da edição no celular). */
  scopeName: string;
  /** Texto sob o título (padrão: como mexer). No casal: "Esta arrumação é só sua…". */
  note?: ReactNode;
  /** Versão curta do aviso para o celular. */
  mobileNote?: ReactNode;
}

export interface DashboardBoardProps<Id extends string> {
  editor: DashboardEditor<Id>;
  /** Título da edição: recebe o foco ao entrar no modo edição. */
  headingRef: RefObject<HTMLHeadingElement | null>;
  columns: GridColumns;
  sizeLabels: Readonly<Record<WidgetSize, string>>;
  /** Desenha um bloco na largura dada (o conteúdo se adapta: P mostra menos que M/G). */
  renderBlock: (id: Id, size: WidgetSize) => ReactNode;
  /** Manchete normal (fora da edição). */
  header: ReactNode;
  edit: DashboardEditTexts;
  /** Conteúdo fixo antes dos blocos (ex.: convite do casal). */
  before?: ReactNode;
  /**
   * Bloco fixo no topo, que não se move nem se oculta (ex.: Saldo do acerto). `inHeader`: fora
   * da edição ele já mora no cabeçalho (o acerto no topo do casal — Fase 3 premium), então só
   * aparece aqui, congelado, no modo edição.
   */
  pinnedTop?: { title: string; content: ReactNode; inHeader?: boolean };
  /** Conteúdo fixo no fim (ex.: Membros e "Sair do casal"). */
  after?: ReactNode;
  /**
   * Entrada de cada bloco no 1º carregamento da sessão (só anima com `data-entering` num
   * ancestral — ver `useSessionEntrance`): tipo e atraso por bloco.
   */
  entrance?: (id: Id, index: number) => { kind: EnterKind; delay: number; y?: number } | undefined;
}

/**
 * Painel com blocos em fila (ADR 0022): fora da edição, a grade de 12 colunas com o último
 * bloco de cada linha esticado; no modo edição (≥ 640px), a mesma grade com alça, Subir/Descer,
 * largura e Ocultar em cada bloco; no celular, uma lista em tela cheia com botões de 40px.
 */
export function DashboardBoard<Id extends string>({
  editor,
  headingRef,
  columns,
  sizeLabels,
  renderBlock,
  header,
  edit,
  before,
  pinnedTop,
  after,
  entrance,
}: DashboardBoardProps<Id>) {
  const tabletUp = useMediaQuery(TABLET_QUERY, true);
  const desktop = useMediaQuery(DESKTOP_QUERY, true);
  const inlineEditing = editor.editing && tabletUp;
  const visible = visibleItems(editor.items);

  let blocks: ReactNode;
  if (editor.status === 'loading') {
    blocks = (
      <LoadingStatus label="Carregando o painel…" className="flex flex-col gap-8">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
      </LoadingStatus>
    );
  } else if (inlineEditing) {
    blocks = (
      <EditableGrid
        editor={editor}
        columns={columns}
        sizeLabels={sizeLabels}
        renderBlock={renderBlock}
        desktop={desktop}
      />
    );
  } else if (visible.length === 0) {
    blocks = (
      <EmptyState
        headingLevel="h2"
        title="Seu painel está vazio"
        description="Todos os blocos estão ocultos. Seus dados continuam aqui."
        action={
          <Button
            variant="secondary"
            icon={<LayoutDashboard aria-hidden="true" />}
            onClick={editor.start}
          >
            Editar painel
          </Button>
        }
      />
    );
  } else {
    blocks = (
      <ViewGrid
        items={visible}
        newIds={editor.newIds}
        columns={columns}
        renderBlock={renderBlock}
        desktop={desktop}
        tabletUp={tabletUp}
        entrance={entrance}
      />
    );
  }

  return (
    <>
      {inlineEditing ? <EditBar editor={editor} edit={edit} headingRef={headingRef} /> : header}
      {!editor.editing && editor.status === 'ready' && editor.newIds.size > 0 ? (
        <NewBlocksNotice editor={editor} />
      ) : null}
      {inlineEditing ? <HiddenDrawer editor={editor} /> : null}
      {inlineEditing ? <Frozen>{before}</Frozen> : before}
      {pinnedTop ? (
        inlineEditing ? (
          <PinnedFrame title={pinnedTop.title}>
            <Frozen>{pinnedTop.content}</Frozen>
          </PinnedFrame>
        ) : pinnedTop.inHeader ? null : (
          pinnedTop.content
        )
      ) : null}
      {blocks}
      {inlineEditing ? <Frozen>{after}</Frozen> : after}

      <MobileEditor
        editor={editor}
        headingRef={headingRef}
        open={editor.editing && !tabletUp}
        edit={edit}
        pinnedTitle={pinnedTop?.title}
      />

      <ConfirmDialog
        open={editor.discard !== null}
        onOpenChange={(open) => {
          if (!open) editor.discard?.onStay();
        }}
        title="Descartar as mudanças?"
        description={editor.discard?.text ?? ''}
        cancelLabel="Continuar editando"
        confirmLabel="Descartar"
        onConfirm={() => {
          editor.discard?.onDiscard();
        }}
      />

      {/* Anúncios do modo edição (no celular, o aviso fica dentro da tela cheia). */}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {inlineEditing || !editor.editing ? editor.announcement : ''}
      </div>
    </>
  );
}

/**
 * Largura do conteúdo pela coluna real: desktop pelas 12 colunas; tablet com meia largura
 * (6) recebe o Pequeno e linha inteira o Médio; no celular (1 coluna) segue o Médio.
 */
function contentSize(
  desktopSpan: number,
  tabletSpan: number,
  desktop: boolean,
  tabletUp: boolean,
): WidgetSize {
  if (desktop) return sizeForSpan(desktopSpan);
  if (tabletUp && tabletSpan <= GRID_HALF) return 'sm';
  return 'md';
}

const GRID_HALF = 6;

/** Fixos durante a edição: esmaecidos e inertes, como o conteúdo dos blocos (fora do Tab). */
function Frozen({ children }: { children: ReactNode }) {
  if (children === null || children === undefined || children === false) return null;
  return (
    <div inert data-frozen="" className="min-w-0 opacity-60 select-none">
      {children}
    </div>
  );
}

// ─── Visualização ──────────────────────────────────────────────────────────────────────

function ViewGrid<Id extends string>({
  items,
  newIds,
  columns,
  renderBlock,
  desktop,
  tabletUp,
  entrance,
}: {
  items: readonly LayoutItem<Id>[];
  newIds: ReadonlySet<Id>;
  columns: GridColumns;
  renderBlock: (id: Id, size: WidgetSize) => ReactNode;
  desktop: boolean;
  tabletUp: boolean;
  entrance: DashboardBoardProps<Id>['entrance'];
}) {
  const onDesktop = packRows(items, columns.desktop);
  const onTablet = packRows(items, columns.tablet);
  return (
    <div className={GRID_CLASS} data-testid="dashboard-grid">
      {items.map((item, i) => {
        const d = onDesktop[i]?.span ?? 12;
        const t = onTablet[i]?.span ?? 12;
        const e = entrance?.(item.id, i);
        return (
          // `data-swap`: o bloco sai e entra na troca de mês. O filho cresce até o fim da linha
          // (blocos alinhados; o rodapé de cada um desce com `margin-top: auto`) — menos o vazio
          // compacto (`data-compact`), que fica logo abaixo da régua.
          <div
            key={item.id}
            data-block={item.id}
            data-swap=""
            {...(e ? enter(e.kind, e.delay, e.y) : {})}
            className={cn(
              'flex min-w-0 flex-col [&>*:not([data-compact])]:flex-1',
              TABLET_SPAN[t],
              DESKTOP_SPAN[d],
            )}
          >
            {/* O conteúdo segue a largura real (o último da linha estica). */}
            <SectionBadgeContext value={newIds.has(item.id) ? <NewBadge /> : null}>
              {renderBlock(item.id, contentSize(d, t, desktop, tabletUp))}
            </SectionBadgeContext>
          </div>
        );
      })}
    </div>
  );
}

// ─── Blocos novos (Fase 7) ─────────────────────────────────────────────────────────────

/** Selo dos blocos que entraram depois do último salvamento do painel (ADR 0025). */
export function NewBadge() {
  return <Badge tone="accent">Novo</Badge>;
}

const joinNames = (names: readonly string[]) =>
  names.length <= 1
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} e ${names[names.length - 1] ?? ''}`;

/**
 * Aviso dos blocos novos para quem já tinha arrumado o painel: eles entraram no fim, visíveis,
 * com o selo "Novo". "Entendi" grava o painel como está e o selo some; "Arrumar o painel" abre a
 * edição (salvar também tira o selo).
 */
function NewBlocksNotice<Id extends string>({ editor }: { editor: DashboardEditor<Id> }) {
  const names = [...editor.newIds].map((id) => editor.metaById.get(id)?.title ?? id);
  return (
    <div
      data-testid="new-blocks-notice"
      className="flex flex-col gap-3 border-l-(length:--size-rule-width) border-accent bg-surface-sunken p-3 tablet:flex-row tablet:items-center tablet:justify-between dark:bg-surface-raised"
    >
      <div className="flex min-w-0 gap-3">
        <Sparkles
          aria-hidden="true"
          className="mt-0.5 size-(--size-icon-md) shrink-0 text-accent"
        />
        <p className="text-body-sm text-text">
          <strong className="font-semibold">
            {names.length === 1 ? 'Bloco novo no seu painel:' : 'Blocos novos no seu painel:'}
          </strong>{' '}
          {joinNames(names)}. {names.length === 1 ? 'Ele entrou' : 'Eles entraram'} no fim, com o
          selo “Novo”. Para mover ou ocultar, use “Editar painel”.
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Button variant="secondary" size="sm" onClick={editor.start}>
          Arrumar o painel
        </Button>
        <Button
          variant="ghost"
          size="sm"
          loading={editor.dismissingNew}
          onClick={editor.dismissNew}
        >
          Entendi
        </Button>
      </div>
    </div>
  );
}

// ─── Barra de edição e gaveta de ocultos ───────────────────────────────────────────────

function EditBar<Id extends string>({
  editor,
  edit,
  headingRef,
}: {
  editor: DashboardEditor<Id>;
  edit: DashboardEditTexts;
  headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  return (
    <div className="flex flex-col gap-3 pb-4 rule-b">
      <div className="flex flex-col gap-4 desktop:flex-row desktop:items-end desktop:justify-between">
        <div className="min-w-0">
          <p className="text-overline text-text-subtle uppercase">{edit.overline}</p>
          <h1
            ref={headingRef}
            tabIndex={-1}
            className="mt-1 font-display text-display text-text opsz-display outline-none"
          >
            {edit.title}
          </h1>
          <div className="mt-2 text-body-sm text-text-subtle">
            {edit.note ?? (
              <p>
                Arraste pela alça{' '}
                <GripVertical aria-hidden="true" className="inline size-4 align-text-bottom" /> ou
                use Subir e Descer para mudar a ordem. Nada muda até você salvar.
              </p>
            )}
          </div>
        </div>
        <div className="flex flex-col items-start gap-2 desktop:items-end">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="ghost"
              icon={<Undo2 aria-hidden="true" />}
              onClick={editor.restoreDefault}
              disabled={editor.saving}
            >
              Restaurar padrão
            </Button>
            <Button variant="secondary" onClick={editor.cancel} disabled={editor.saving}>
              Cancelar
            </Button>
            <Button
              icon={<Check aria-hidden="true" />}
              loading={editor.saving}
              onClick={editor.save}
            >
              {editor.saving ? 'Salvando…' : 'Salvar painel'}
            </Button>
          </div>
          {editor.saving ? (
            <p
              role="status"
              className="inline-flex items-center gap-1.5 text-label text-text-subtle"
            >
              <LoaderCircle
                aria-hidden="true"
                className="size-3.5 motion-safe:animate-spin reduced-motion:animate-[spin_1.6s_linear_infinite]"
              />
              Salvando seu painel…
            </p>
          ) : editor.dirty ? (
            <p className="inline-flex items-center gap-1.5 text-label text-text-subtle">
              <span aria-hidden="true" className="size-2 rounded-full bg-warning" />
              Mudanças ainda não salvas
            </p>
          ) : null}
        </div>
      </div>
      {editor.saveError && !editor.saving ? (
        <FormAlert tone="error" title="Não deu para salvar agora.">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>Suas mudanças continuam aqui. Verifique a conexão e tente de novo.</span>
            <Button variant="secondary" size="sm" onClick={editor.save}>
              Tentar de novo
            </Button>
          </div>
        </FormAlert>
      ) : null}
    </div>
  );
}

function HiddenDrawer<Id extends string>({
  editor,
  compact = false,
}: {
  editor: DashboardEditor<Id>;
  compact?: boolean;
}) {
  const titleId = useId();
  const hidden = hiddenItems(editor.items);
  return (
    <section
      aria-labelledby={titleId}
      tabIndex={-1}
      data-editor-focus="hidden-drawer"
      className={cn(
        'flex flex-col gap-2 outline-none',
        !compact &&
          'border border-dashed border-border-input bg-surface-sunken p-3 dark:bg-surface',
      )}
    >
      <h2 id={titleId} className="text-overline text-text-subtle uppercase">
        Blocos ocultos ({hidden.length})
      </h2>
      {hidden.length === 0 ? (
        <p className="text-body-sm text-text-subtle">
          Nenhum bloco oculto. Use “Ocultar” em um bloco para tirá-lo do painel sem perder nada.
        </p>
      ) : (
        <ul className={cn('flex gap-2', compact ? 'flex-col' : 'flex-wrap')}>
          {hidden.map((item) => {
            const meta = editor.metaById.get(item.id);
            const title = meta?.title ?? item.id;
            return (
              <li
                key={item.id}
                className={cn(
                  'flex items-center gap-3 py-2',
                  compact
                    ? 'hairline-b'
                    : 'border border-border bg-surface px-3 dark:bg-surface-raised',
                )}
              >
                <EyeOff aria-hidden="true" className="size-4 shrink-0 text-text-subtle" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate text-body-sm font-semibold text-text">{title}</span>
                    {editor.newIds.has(item.id) ? <NewBadge /> : null}
                  </span>
                  {meta ? (
                    <span className="truncate text-label text-text-subtle">{meta.description}</span>
                  ) : null}
                </span>
                <Button
                  variant="secondary"
                  size={compact ? 'md' : 'sm'}
                  icon={<Plus aria-hidden="true" />}
                  aria-label={`Mostrar ${title}`}
                  data-editor-focus={`${item.id}:show`}
                  disabled={editor.saving}
                  onClick={() => {
                    editor.show(item.id);
                  }}
                  className={compact ? 'h-(--size-control-lg)' : undefined}
                >
                  Mostrar
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function PinnedFrame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col border border-dashed border-border-input">
      <div className="flex items-center gap-2 bg-surface-sunken px-3 py-2 dark:bg-surface-raised">
        <Lock aria-hidden="true" className="size-4 text-text-subtle" />
        <span className="text-body-sm font-semibold text-text">{title}</span>
        <span className="ml-auto text-label text-text-subtle">Fixo — sempre aparece aqui</span>
      </div>
      <div className="p-3">{children}</div>
    </div>
  );
}

// ─── Grade editável (≥ 640px) ─────────────────────────────────────────────────────────

const KEYBOARD_HELP =
  'Para mover pelo teclado: Espaço pega o bloco, as setas mudam a posição, Espaço solta e Esc cancela. Ou use os botões Subir e Descer.';

function useDragAnnouncements<Id extends string>(editor: DashboardEditor<Id>): Announcements {
  const total = visibleItems(editor.items).length;
  const pos = (id: UniqueIdentifier) =>
    visibleItems(editor.items).findIndex((i) => i.id === id) + 1;
  const name = (id: UniqueIdentifier) => editor.metaById.get(String(id))?.title ?? String(id);
  return {
    onDragStart: ({ active }) =>
      `${name(active.id)} pego. Posição ${String(pos(active.id))} de ${String(total)}.`,
    onDragOver: ({ active, over }) =>
      over
        ? `${name(active.id)}, movido para a posição ${String(pos(over.id))} de ${String(total)}.`
        : `${name(active.id)} fora do painel.`,
    // O soltar é anunciado pelo próprio editor (mesma frase do teclado e dos botões).
    onDragEnd: () => undefined,
    onDragCancel: ({ active }) =>
      `Movimento cancelado. ${name(active.id)} voltou para a posição ${String(pos(active.id))} de ${String(total)}.`,
  };
}

function useBoardSensors() {
  return useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    // No celular, toque longo na alça (os botões são o caminho principal).
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 6 } }),
  );
}

function EditableGrid<Id extends string>({
  editor,
  columns,
  sizeLabels,
  renderBlock,
  desktop,
}: {
  editor: DashboardEditor<Id>;
  columns: GridColumns;
  sizeLabels: Readonly<Record<WidgetSize, string>>;
  renderBlock: (id: Id, size: WidgetSize) => ReactNode;
  desktop: boolean;
}) {
  const visible = visibleItems(editor.items);
  const onDesktop = packRows(visible, columns.desktop);
  const onTablet = packRows(visible, columns.tablet);
  const [active, setActive] = useState<Id | null>(null);
  const sensors = useBoardSensors();
  const announcements = useDragAnnouncements(editor);
  const motion = useMotionToken();
  const helpId = useId();
  const activeMeta = active ? editor.metaById.get(active) : undefined;

  const onDragEnd = ({ active: a, over }: DragEndEvent) => {
    setActive(null);
    if (!over || a.id === over.id) return;
    const to = visible.findIndex((i) => i.id === over.id);
    const item = visible.find((i) => i.id === a.id);
    if (item && to >= 0) editor.moveTo(item.id, to);
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      accessibility={{
        announcements,
        screenReaderInstructions: { draggable: KEYBOARD_HELP },
      }}
      onDragStart={({ active: a }: DragStartEvent) => {
        setActive(visible.find((i) => i.id === a.id)?.id ?? null);
      }}
      onDragEnd={onDragEnd}
      onDragCancel={() => {
        setActive(null);
      }}
    >
      <p id={helpId} className="sr-only">
        {KEYBOARD_HELP}
      </p>
      <SortableContext items={visible.map((i) => i.id)} strategy={rectSortingStrategy}>
        <ol aria-label="Blocos do painel" className={GRID_CLASS}>
          {visible.map((item, i) => {
            const d = onDesktop[i];
            const t = onTablet[i];
            const meta = editor.metaById.get(item.id);
            return (
              <Fragment key={item.id}>
                <EditableBlock
                  editor={editor}
                  item={item}
                  meta={meta}
                  position={i + 1}
                  total={visible.length}
                  helpId={helpId}
                  className={cn(TABLET_SPAN[t?.cols ?? 12], DESKTOP_SPAN[d?.cols ?? 12])}
                  columns={columns}
                  sizeLabels={sizeLabels}
                  motion={motion}
                  desktop={desktop}
                >
                  {renderBlock(
                    item.id,
                    desktop ? item.size : contentSize(d?.cols ?? 12, t?.cols ?? 12, false, true),
                  )}
                </EditableBlock>
                {d && d.fillAfter > 0 ? (
                  <StretchFiller
                    className={cn('hidden desktop:flex', DESKTOP_SPAN[d.fillAfter])}
                    title={meta?.title ?? item.id}
                  />
                ) : null}
                {t && t.fillAfter > 0 ? (
                  <StretchFiller
                    className={cn('hidden tablet:flex desktop:hidden', TABLET_SPAN[t.fillAfter])}
                    title={meta?.title ?? item.id}
                  />
                ) : null}
              </Fragment>
            );
          })}
        </ol>
      </SortableContext>
      <DragOverlay dropAnimation={motion.duration > 0 ? motion : null}>
        {active && activeMeta ? (
          <div className="flex h-full w-full flex-col border border-accent bg-surface-raised shadow-overlay motion-safe:rotate-1 dark:bg-surface-overlay">
            <div className="flex items-center gap-2 bg-surface-sunken px-3 py-2 dark:bg-surface-raised">
              <GripVertical aria-hidden="true" className="size-4 text-text-subtle" />
              <span className="text-body-sm font-semibold text-text">{activeMeta.title}</span>
            </div>
            <p className="p-3 text-body-sm text-text-subtle">{activeMeta.description}</p>
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

/** O espaço que o último bloco da linha ocupa esticado, à vista só na edição. */
function StretchFiller({ className, title }: { className: string; title: string }) {
  return (
    <li
      aria-hidden="true"
      className={cn(
        'min-h-24 items-center justify-center border border-dashed border-border px-3 text-center text-label text-text-subtle',
        className,
      )}
    >
      … {title} se estica até aqui
    </li>
  );
}

function EditableBlock<Id extends string>({
  editor,
  item,
  meta,
  position,
  total,
  helpId,
  className,
  columns,
  sizeLabels,
  motion,
  desktop,
  children,
}: {
  editor: DashboardEditor<Id>;
  item: LayoutItem<Id>;
  meta: BlockMeta<Id> | undefined;
  position: number;
  total: number;
  helpId: string;
  className: string;
  columns: GridColumns;
  sizeLabels: Readonly<Record<WidgetSize, string>>;
  motion: { duration: number; easing: string };
  desktop: boolean;
  children: ReactNode;
}) {
  const {
    setNodeRef,
    setActivatorNodeRef,
    listeners,
    transform,
    transition,
    isDragging,
    overIndex,
  } = useSortable({ id: item.id, disabled: editor.saving, transition: motion });
  const titleId = useId();
  const title = meta?.title ?? item.id;
  const sizes = meta?.sizes ?? [item.size];
  const grabbed = editor.grabbed === item.id;
  const moved = editor.lastMoved === item.id;
  // No tablet a largura escolhida pode não mudar nada (casal: Metade e Inteira ocupam a linha
  // toda; pessoal: Médio e Grande). A escolha fica guardada para o computador — e o aviso diz isso.
  const twin = desktop
    ? undefined
    : sizes.find((s) => s !== item.size && columns.tablet[s] === columns.tablet[item.size]);
  const sizeNote = twin
    ? `${sizes
        .filter((s) => s === twin || s === item.size)
        .map((s) => sizeLabels[s])
        .join(' e ')} ficam iguais nesta tela; a diferença aparece no computador.`
    : undefined;

  const onHandleKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (editor.saving) return;
    if (!grabbed) {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        editor.grab(item.id);
      }
      return;
    }
    switch (e.key) {
      case 'ArrowUp':
      case 'ArrowLeft':
        e.preventDefault();
        editor.nudge(item.id, -1);
        break;
      case 'ArrowDown':
      case 'ArrowRight':
        e.preventDefault();
        editor.nudge(item.id, 1);
        break;
      case ' ':
      case 'Enter':
        e.preventDefault();
        editor.drop(item.id);
        break;
      case 'Escape':
        e.preventDefault();
        e.stopPropagation();
        editor.cancelGrab(item.id);
        break;
      default:
        break;
    }
  };

  return (
    <li
      ref={setNodeRef}
      aria-labelledby={titleId}
      data-block={item.id}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        'relative flex min-w-0 flex-col border border-dashed border-border-input',
        (grabbed || moved) && 'border-solid border-accent',
        className,
      )}
    >
      <div className="flex flex-col gap-2 bg-surface-sunken px-2 py-2 dark:bg-surface-raised">
        {/* Bloco estreito (P no desktop, metade no tablet): os botões descem para a linha de baixo
            em vez de cortar o nome do bloco. */}
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <button
            ref={setActivatorNodeRef}
            {...listeners}
            type="button"
            aria-label={`Mover ${title}`}
            aria-describedby={helpId}
            aria-pressed={grabbed}
            data-editor-focus={`${item.id}:handle`}
            disabled={editor.saving}
            onKeyDown={onHandleKey}
            onBlur={(e) => {
              // Foco foi para outro controle: solta onde está (reordenar não conta).
              if (grabbed && e.relatedTarget) editor.drop(item.id);
            }}
            className={cn(
              'focus-ring transition-fast inline-flex size-(--size-control-sm) shrink-0 cursor-grab touch-none items-center justify-center rounded-control text-text-subtle',
              'hover:bg-interaction-hover aria-pressed:bg-accent aria-pressed:text-accent-contrast disabled:cursor-not-allowed disabled:opacity-50',
            )}
          >
            <GripVertical aria-hidden="true" className="size-4" />
          </button>
          <span
            id={titleId}
            className="min-w-0 flex-1 basis-24 text-body-sm leading-tight font-semibold text-wrap text-text"
          >
            {title}
          </span>
          {editor.newIds.has(item.id) ? <NewBadge /> : null}
          <span className="shrink-0 text-label text-text-subtle tabular-nums">
            {position} de {total}
          </span>
          <div className="ml-auto flex shrink-0 items-center gap-1">
            {sizes.length === 1 ? (
              <span className="inline-flex items-center gap-1 text-label text-text-subtle">
                <Lock aria-hidden="true" className="size-3.5" />
                Sempre na linha inteira
              </span>
            ) : null}
            <IconButton
              label={`Subir ${title}`}
              icon={<ArrowUp />}
              variant="secondary"
              data-editor-focus={`${item.id}:up`}
              disabled={position === 1 || editor.saving}
              onClick={() => {
                editor.move(item.id, -1);
              }}
              className="size-(--size-control-sm)"
            />
            <IconButton
              label={`Descer ${title}`}
              icon={<ArrowDown />}
              variant="secondary"
              data-editor-focus={`${item.id}:down`}
              disabled={position === total || editor.saving}
              onClick={() => {
                editor.move(item.id, 1);
              }}
              className="size-(--size-control-sm)"
            />
            <Button
              variant="secondary"
              size="sm"
              icon={<EyeOff aria-hidden="true" />}
              aria-label={`Ocultar ${title}`}
              data-editor-focus={`${item.id}:hide`}
              disabled={editor.saving}
              onClick={() => {
                editor.hide(item.id);
              }}
            >
              Ocultar
            </Button>
          </div>
        </div>
        {sizes.length > 1 ? (
          <SizePicker
            blockTitle={title}
            sizes={sizes}
            labels={sizeLabels}
            columns={columns.desktop}
            value={item.size}
            note={sizeNote}
            disabled={editor.saving}
            onChange={(size) => {
              editor.resize(item.id, size, sizeLabels[size]);
            }}
          />
        ) : null}
      </div>
      {/* Conteúdo esmaecido de propósito: aqui se arruma, não se lê (e nada dentro recebe foco). */}
      <div inert className="min-w-0 p-3 opacity-60 select-none">
        {children}
      </div>
      {isDragging ? (
        <div
          aria-hidden="true"
          className="absolute inset-0 flex items-center justify-center border-2 border-dashed border-accent bg-accent-subtle text-body-sm font-semibold text-text"
        >
          Solte aqui — posição {String((overIndex >= 0 ? overIndex : position - 1) + 1)}
        </div>
      ) : null}
    </li>
  );
}

// ─── Celular (< 640px): lista em tela cheia ────────────────────────────────────────────

function MobileEditor<Id extends string>({
  editor,
  headingRef,
  open,
  edit,
  pinnedTitle,
}: {
  editor: DashboardEditor<Id>;
  headingRef: RefObject<HTMLHeadingElement | null>;
  open: boolean;
  edit: DashboardEditTexts;
  pinnedTitle: string | undefined;
}) {
  const descId = useId();
  const listTitleId = useId();
  const visible = visibleItems(editor.items);
  const sensors = useBoardSensors();
  const motion = useMotionToken();
  const announcements = useDragAnnouncements(editor);

  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) editor.cancel();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          aria-describedby={descId}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            headingRef.current?.focus();
          }}
          onEscapeKeyDown={(e) => {
            // Esc com um bloco "pego" só cancela o movimento.
            if (editor.grabbed) e.preventDefault();
          }}
          className="fixed inset-0 z-50 flex flex-col bg-surface text-text data-[state=open]:animate-fade-in"
        >
          <header className="flex items-center gap-2 px-2 py-2 hairline-b">
            <IconButton
              size="lg"
              label="Fechar edição"
              icon={<X />}
              onClick={editor.cancel}
              disabled={editor.saving}
            />
            <DialogPrimitive.Title
              ref={headingRef}
              tabIndex={-1}
              className="font-display text-section text-text opsz-section outline-none"
            >
              Editar painel
            </DialogPrimitive.Title>
            <span className="ml-auto pr-2 text-label text-text-subtle">{edit.scopeName}</span>
          </header>

          <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 py-3">
            <p id={descId} className="text-body-sm text-text-subtle">
              Use Subir e Descer para mudar a ordem e Ocultar para tirar um bloco. No celular os
              blocos ocupam a largura toda.
            </p>
            {edit.mobileNote ? (
              <div className="text-body-sm text-text-subtle">{edit.mobileNote}</div>
            ) : null}
            {editor.saveError && !editor.saving ? (
              <FormAlert tone="error" title="Não deu para salvar.">
                Suas mudanças continuam aqui.
              </FormAlert>
            ) : null}
            {pinnedTitle ? (
              <div className="flex items-center gap-3 py-2 hairline-b">
                <Lock aria-hidden="true" className="size-4 text-text-subtle" />
                <span className="flex flex-col">
                  <span className="text-body-sm font-semibold text-text">{pinnedTitle}</span>
                  <span className="text-label text-text-subtle">Fixo no topo</span>
                </span>
              </div>
            ) : null}

            <section aria-labelledby={listTitleId} className="flex flex-col gap-2">
              <h2 id={listTitleId} className="text-overline text-text-subtle uppercase">
                No painel ({visible.length})
              </h2>
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                accessibility={{ announcements }}
                onDragEnd={({ active, over }) => {
                  if (!over || active.id === over.id) return;
                  const to = visible.findIndex((i) => i.id === over.id);
                  const item = visible.find((i) => i.id === active.id);
                  if (item && to >= 0) editor.moveTo(item.id, to);
                }}
              >
                <SortableContext
                  items={visible.map((i) => i.id)}
                  strategy={verticalListSortingStrategy}
                >
                  <ol className="flex flex-col">
                    {visible.map((item, i) => (
                      <MobileRow
                        key={item.id}
                        editor={editor}
                        item={item}
                        position={i + 1}
                        total={visible.length}
                        motion={motion}
                      />
                    ))}
                  </ol>
                </SortableContext>
              </DndContext>
              <p
                role="status"
                aria-live="polite"
                aria-atomic="true"
                className="min-h-5 font-display text-body-sm text-text-subtle italic"
              >
                {open ? editor.announcement : ''}
              </p>
            </section>

            <HiddenDrawer editor={editor} compact />

            <div>
              <Button
                variant="ghost"
                icon={<Undo2 aria-hidden="true" />}
                onClick={editor.restoreDefault}
                disabled={editor.saving}
              >
                Restaurar padrão
              </Button>
            </div>
          </div>

          <footer className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 bg-surface px-4 pt-3 pb-[max(env(safe-area-inset-bottom),var(--space-150))] hairline-t">
            <Button variant="secondary" size="lg" onClick={editor.cancel} disabled={editor.saving}>
              Cancelar
            </Button>
            <Button size="lg" loading={editor.saving} onClick={editor.save}>
              {editor.saving ? 'Salvando…' : editor.saveError ? 'Tentar de novo' : 'Salvar painel'}
            </Button>
          </footer>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function MobileRow<Id extends string>({
  editor,
  item,
  position,
  total,
  motion,
}: {
  editor: DashboardEditor<Id>;
  item: LayoutItem<Id>;
  position: number;
  total: number;
  motion: { duration: number; easing: string };
}) {
  const { setNodeRef, setActivatorNodeRef, listeners, transform, transition } = useSortable({
    id: item.id,
    disabled: editor.saving,
    transition: motion,
  });
  const meta = editor.metaById.get(item.id);
  const title = meta?.title ?? item.id;
  const moved = editor.lastMoved === item.id;
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        'grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 py-2 hairline-b',
        moved && 'bg-accent-subtle',
      )}
    >
      {/* Arrastar no celular: toque longo na alça (fora da ordem de Tab — os botões bastam). */}
      <span
        ref={setActivatorNodeRef}
        {...listeners}
        aria-hidden="true"
        className="flex size-6 touch-none items-center justify-center text-text-subtle"
      >
        <GripVertical className="size-4" />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="flex items-center gap-2">
          <span className="text-body-sm leading-tight font-semibold text-text">{title}</span>
          {editor.newIds.has(item.id) ? <NewBadge /> : null}
        </span>
        <span className="line-clamp-2 text-label text-text-subtle">
          {ordinal(position)}
          {meta ? ` · ${meta.description}` : ''}
        </span>
      </span>
      <span className="flex items-center gap-1">
        <IconButton
          size="lg"
          variant="secondary"
          label={`Subir ${title}`}
          icon={<ArrowUp />}
          data-editor-focus={`${item.id}:up`}
          disabled={position === 1 || editor.saving}
          onClick={() => {
            editor.move(item.id, -1);
          }}
          hideTooltip
        />
        <IconButton
          size="lg"
          variant="secondary"
          label={`Descer ${title}`}
          icon={<ArrowDown />}
          data-editor-focus={`${item.id}:down`}
          disabled={position === total || editor.saving}
          onClick={() => {
            editor.move(item.id, 1);
          }}
          hideTooltip
        />
        <IconButton
          size="lg"
          variant="secondary"
          label={`Ocultar ${title}`}
          icon={<EyeOff />}
          data-editor-focus={`${item.id}:hide`}
          disabled={editor.saving}
          onClick={() => {
            editor.hide(item.id);
          }}
          hideTooltip
        />
      </span>
    </li>
  );
}
