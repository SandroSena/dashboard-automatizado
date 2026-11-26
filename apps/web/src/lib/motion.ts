import { keepPreviousData, useQueryClient } from '@tanstack/react-query';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from 'react';
import { queryRoots } from '@/lib/api/keys';

/**
 * Movimento do painel (redesenho premium, Fase 2 — ADR 0026). Durações e curvas vêm dos tokens
 * `--motion-*` (lidos do CSS na hora, com os valores do token como reserva para o jsdom).
 */

const FALLBACK_MS: Readonly<Record<string, number>> = {
  'swap-exit': 120,
  swap: 220,
  highlight: 1400,
  'entrance-fill': 700,
};
const FALLBACK_EASING = 'cubic-bezier(0.23, 1, 0.32, 1)';

/** Duração de um token (`--motion-duration-<name>`) em ms. */
export function motionMs(name: string): number {
  if (typeof window === 'undefined') return FALLBACK_MS[name] ?? 0;
  const raw = getComputedStyle(document.documentElement).getPropertyValue(
    `--motion-duration-${name}`,
  );
  const ms = Number.parseFloat(raw);
  return Number.isFinite(ms) ? ms : (FALLBACK_MS[name] ?? 0);
}

function easingOut(): string {
  if (typeof window === 'undefined') return FALLBACK_EASING;
  const raw = getComputedStyle(document.documentElement)
    .getPropertyValue('--motion-easing-out')
    .trim();
  return raw || FALLBACK_EASING;
}

/** "Menos movimento": a preferência do sistema ou a emulação das stories (`data-reduced-motion`). */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  if (document.documentElement.hasAttribute('data-reduced-motion')) return true;
  return typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;
}

const canAnimate = (el: Element): el is HTMLElement =>
  typeof (el as HTMLElement).animate === 'function';

const SWAP_EXIT_ID = 'month-swap-exit';
/** O conteúdo novo, escondido enquanto o skeleton cumpre o tempo mínimo na tela. */
const SWAP_HOLD_ID = 'month-swap-hold';
const SWAP_SELECTOR = '[data-swap]';

/** Deslocamento da troca de mês (px): sai na direção contrária, entra do lado do mês novo. */
const SWAP_SHIFT = 10;

/** Quanto a troca de mês espera os dados novos antes de mostrar os skeletons. */
const SKELETON_DELAY_MS = 300;

/** Depois que aparecem, os skeletons ficam pelo menos isto na tela (sem piscar). */
const SKELETON_MIN_MS = 300;

/** Consultas que guardam o mês anterior (apagado) enquanto o novo chega. */
const HELD_ROOTS = [
  queryRoots.dashboard,
  queryRoots.budgets,
  queryRoots.transactions,
  queryRoots.household,
] as const;

/**
 * Troca de mês com movimento (protótipo `switchMonth`, revisado no parecer da Fase 2): ao trocar,
 * a URL muda **na hora** (a busca começa junto) e os blocos marcados com `data-swap` saem na
 * direção contrária (`swap-exit`, 120ms). Enquanto o mês novo não chega, as consultas do painel
 * guardam o mês anterior (`placeholderData: keepPreviousData`, apagado pela saída) — sem piscar
 * skeleton. Quando os dados chegam (`ready`), o mês novo entra com `blur(2px)` + ±10px (`swap`,
 * 220ms, `ease-out`). Se passar de 300ms, os skeletons aparecem (com a entrada) e os números
 * entram de novo quando chegarem. Com menos movimento, só opacidade. Números não contam.
 *
 * Tempo mínimo do skeleton (Fase 3, decidido na **exibição**, não na rede): a hora em que os
 * skeletons apareceram fica guardada; os dados do mês novo entram no cache assim que chegam, mas
 * a fase de carregamento só termina em `max(dados prontos, hora + 300ms)`. Se os números chegam
 * antes disso, uma cópia estática dos skeletons (tirada quando eles apareceram) fica por cima, o
 * conteúdo novo espera escondido e entra quando a janela fecha — sem piscar.
 */
export function useMonthSwap(
  rootRef: RefObject<HTMLElement | null>,
  month: string,
  onMonthChange: (month: string) => void,
  /** Os dados do mês na URL chegaram (não são mais os do mês anterior, `isPlaceholderData`). */
  ready: boolean,
): { changeMonth: (next: string) => void } {
  const queryClient = useQueryClient();
  // Re-renderiza o painel quando a retenção liga/desliga (as consultas leem os padrões de novo).
  const [phase, setPhase] = useState<'idle' | 'holding' | 'loading'>('idle');
  const pending = useRef<{ dir: number; to: string } | null>(null);
  /** A entrada dos skeletons fica armada até eles estarem no DOM (efeito de layout). */
  const armSkeleton = useRef(false);
  /** Quando os skeletons apareceram, e a cópia deles (para segurá-los até o tempo mínimo). */
  const skeleton = useRef<{ at: number; snapshots: Map<HTMLElement, HTMLElement> } | null>(null);
  const overlays = useRef<HTMLElement[]>([]);
  const release = useRef<number | undefined>(undefined);

  const clearOverlays = useCallback(() => {
    window.clearTimeout(release.current);
    for (const o of overlays.current) o.remove();
    overlays.current = [];
  }, []);
  const timer = useRef<number | undefined>(undefined);

  const hold = useCallback(
    (on: boolean) => {
      for (const root of HELD_ROOTS) {
        queryClient.setQueryDefaults(root, { placeholderData: on ? keepPreviousData : undefined });
      }
    },
    [queryClient],
  );

  const elements = useCallback(
    () => [...(rootRef.current?.querySelectorAll(SWAP_SELECTOR) ?? [])].filter(canAnimate),
    [rootRef],
  );

  /** Tira o "apagado" da saída e faz a entrada (do lado do mês novo). */
  const enterNow = useCallback(
    (dir: number) => {
      const reduced = prefersReducedMotion();
      for (const el of elements()) {
        for (const a of el.getAnimations()) {
          if (a.id === SWAP_EXIT_ID || a.id === SWAP_HOLD_ID) a.cancel();
        }
        el.animate(
          [
            {
              opacity: 0,
              filter: reduced ? 'none' : 'blur(2px)',
              translate: `${String(reduced ? 0 : SWAP_SHIFT * dir)}px 0`,
            },
            { opacity: 1, filter: 'blur(0)', translate: '0 0' },
          ],
          { duration: motionMs('swap'), easing: easingOut() },
        );
      }
    },
    [elements],
  );

  const changeMonth = useCallback(
    (next: string) => {
      const from = pending.current?.to ?? month;
      if (next === from) return;
      // Trocou de novo enquanto um skeleton cumpria o tempo mínimo: a cópia sai junto.
      clearOverlays();
      skeleton.current = null;
      const els = elements();
      if (els.length === 0) {
        onMonthChange(next);
        return;
      }
      const dir = next > from ? 1 : -1;
      const reduced = prefersReducedMotion();
      // Um quadro só (o "de" é o valor atual): um clique no meio da saída continua dela.
      for (const el of els) {
        el.animate(
          [
            {
              opacity: 0,
              filter: reduced ? 'none' : 'blur(2px)',
              translate: `${String(reduced ? 0 : -SWAP_SHIFT * dir)}px 0`,
            },
          ],
          {
            id: SWAP_EXIT_ID,
            duration: motionMs('swap-exit'),
            easing: easingOut(),
            fill: 'forwards',
          },
        );
      }
      // A busca começa junto com a saída; enquanto isso os blocos guardam o mês anterior
      // (apagado), sem piscar skeleton.
      pending.current = { dir, to: next };
      hold(true);
      setPhase('holding');
      onMonthChange(next);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        if (!pending.current) return;
        // Demorou: mostra os skeletons do mês novo (e os números entram quando chegarem). A
        // entrada é armada no efeito de layout, depois que os skeletons estão no DOM e antes
        // do paint; e as respostas que chegarem logo em seguida esperam a janela mínima.
        armSkeleton.current = true;
        hold(false);
        setPhase('loading');
      }, SKELETON_DELAY_MS);
    },
    [clearOverlays, elements, hold, month, onMonthChange],
  );

  useLayoutEffect(() => {
    if (phase !== 'loading' || !armSkeleton.current || !pending.current) return;
    armSkeleton.current = false;
    enterNow(pending.current.dir);
    // Os skeletons estão no DOM: guarda a hora e uma cópia de cada bloco.
    const snapshots = new Map<HTMLElement, HTMLElement>();
    for (const el of elements()) {
      const copy = el.cloneNode(true);
      if (copy instanceof HTMLElement) snapshots.set(el, copy);
    }
    skeleton.current = { at: performance.now(), snapshots };
  }, [elements, enterNow, phase]);

  useLayoutEffect(() => {
    const p = pending.current;
    if (!p || month !== p.to || !ready) return;
    pending.current = null;
    armSkeleton.current = false;
    window.clearTimeout(timer.current);
    hold(false);
    setPhase('idle');
    const shown = skeleton.current;
    skeleton.current = null;
    const wait = shown ? SKELETON_MIN_MS - (performance.now() - shown.at) : 0;
    if (!shown || wait <= 0) {
      enterNow(p.dir);
      return;
    }
    // Os números chegaram antes do tempo mínimo do skeleton: a cópia dos skeletons fica por cima
    // (mesmo lugar e largura), o conteúdo novo espera escondido e entra quando a janela fecha.
    clearOverlays();
    for (const el of elements()) {
      el.animate([{ opacity: 0 }], { id: SWAP_HOLD_ID, duration: 1, fill: 'forwards' });
      const copy = shown.snapshots.get(el);
      if (!copy) continue;
      const r = el.getBoundingClientRect();
      // A cópia vive no `body`, FORA do `@container` do painel e dos ancestrais originais: o que
      // depender de `cqi`, de container queries ou de seletores de ancestral (`[data-entering]`,
      // `.group`, `:has()`…) não vale nela. Serve só para skeletons (formas simples, larguras
      // fixas pelo próprio bloco), por no máximo 300ms.
      copy.setAttribute('aria-hidden', 'true');
      copy.inert = true;
      copy.setAttribute('data-swap-skeleton', '');
      // O pulso da cópia continua na mesma fase do original (que começou quando os skeletons
      // apareceram): atraso negativo igual ao tempo já decorrido.
      const elapsed = `${String(-Math.round(performance.now() - shown.at))}ms`;
      for (const pulse of [copy, ...copy.querySelectorAll<HTMLElement>('[data-slot="skeleton"]')]) {
        pulse.style.animationDelay = elapsed;
      }
      copy.removeAttribute('data-swap');
      Object.assign(copy.style, {
        position: 'absolute',
        left: `${String(r.left + window.scrollX)}px`,
        top: `${String(r.top + window.scrollY)}px`,
        width: `${String(r.width)}px`,
        margin: '0',
        pointerEvents: 'none',
      });
      document.body.append(copy);
      overlays.current.push(copy);
    }
    release.current = window.setTimeout(() => {
      for (const o of overlays.current) o.remove();
      overlays.current = [];
      enterNow(p.dir);
    }, wait);
  }, [clearOverlays, elements, enterNow, hold, month, ready]);

  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      clearOverlays();
      hold(false);
    },
    [clearOverlays, hold],
  );

  return { changeMonth };
}

const ENTRANCE_KEY = 'financas:painel-entrou';

/**
 * Entrada do painel só no 1º carregamento da sessão (`sessionStorage`): quando o topo tem
 * dados, marca o contêiner com `data-entering` (o CSS anima os `data-enter` de dentro, cada um
 * com o seu atraso) e tira a marca quando acaba. Trocar de rota depois não anima de novo.
 * Mexe direto no atributo (sem estado): nada re-renderiza e nada bloqueia clique.
 */
export function useSessionEntrance(rootRef: RefObject<HTMLElement | null>, ready: boolean): void {
  const decided = useRef(false);
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (decided.current || !ready || !root) return;
    decided.current = true;
    let seen = true;
    try {
      seen = window.sessionStorage.getItem(ENTRANCE_KEY) === '1';
      window.sessionStorage.setItem(ENTRANCE_KEY, '1');
    } catch {
      // Sem sessionStorage (modo privado restrito): não anima.
    }
    if (seen) return;
    root.setAttribute('data-entering', '');
    // A última entrada (grade) começa em 240ms e dura 480ms; a barra do medidor, 700ms.
    window.setTimeout(() => {
      root.removeAttribute('data-entering');
    }, 1200);
  }, [ready, rootRef]);
}

export type EnterKind = 'rise' | 'fade' | 'figure' | 'fill' | 'reveal';

/**
 * Atributos de entrada de um contêiner: tipo e atraso (curto e não uniforme, como no protótipo)
 * e, no `rise`, o deslocamento.
 */
export function enter(
  kind: EnterKind,
  delayMs: number,
  riseY?: number,
): { 'data-enter': string; style: CSSProperties } {
  const style: Record<string, string> = { '--enter-delay': `${String(delayMs)}ms` };
  if (riseY !== undefined) style['--enter-y'] = `${String(riseY)}px`;
  return { 'data-enter': kind === 'rise' ? '' : kind, style };
}

/**
 * Entrada ao abrir a tela (telas de entrada — Entrar, Criar conta, Autorizar, Convite; Fase 3
 * premium): como são vistas raramente, animam sempre que montam. Marca o contêiner com
 * `data-entering` antes do 1º paint (`useLayoutEffect`) e tira quando a última entrada acaba.
 */
export function useMountEntrance(rootRef: RefObject<HTMLElement | null>, totalMs = 1300): void {
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    root.setAttribute('data-entering', '');
    const timer = window.setTimeout(() => {
      root.removeAttribute('data-entering');
    }, totalMs);
    return () => {
      window.clearTimeout(timer);
      root.removeAttribute('data-entering');
    };
  }, [rootRef, totalMs]);
}
