import { useLayoutEffect, useRef, type RefObject } from 'react';

/**
 * Indicador deslizante (redesenho premium, Fase 3 — protótipo `wireMast`/`wireLanc`): mede o item
 * ativo dentro do contêiner e posiciona o indicador sob ele. O CSS (`[data-slide-indicator]` no
 * globals.css) só anima depois da 1ª medida (`data-ready`): ao carregar a página, o indicador já
 * nasce no lugar. Mudanças de tamanho (fonte carregando, janela) reposicionam sem animar.
 *
 * - `scale` (padrão): `translateX` + `scaleX` sobre uma base de 100px — só transform, para os
 *   fios de 2px do cabeçalho (sem cantos para distorcer);
 * - `width`: `translateX` + largura — para a pílula do segmentado, que tem cantos arredondados
 *   (a escala os achataria).
 *
 * `activeKey` muda quando o item ativo muda (rota, escopo, filtro). Sem item ativo, o indicador
 * some (opacidade) e a próxima aparição não desliza de onde estava.
 */
export function useSlidingIndicator(
  containerRef: RefObject<HTMLElement | null>,
  activeSelector: string,
  activeKey: unknown,
  mode: 'scale' | 'width' = 'scale',
): RefObject<HTMLSpanElement | null> {
  const indicatorRef = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const container = containerRef.current;
    const indicator = indicatorRef.current;
    if (!container || !indicator) return;

    let frame = 0;
    const place = (animate: boolean) => {
      const active = container.querySelector<HTMLElement>(activeSelector);
      if (!active) {
        indicator.style.opacity = '0';
        indicator.removeAttribute('data-ready');
        return;
      }
      const wasHidden = indicator.style.opacity === '0';
      if (!animate || wasHidden) indicator.removeAttribute('data-ready');
      const box = container.getBoundingClientRect();
      const rect = active.getBoundingClientRect();
      const x = rect.left - box.left;
      if (mode === 'scale') {
        indicator.style.width = '100px';
        indicator.style.transform = `translateX(${String(x)}px) scaleX(${String(rect.width / 100)})`;
      } else {
        indicator.style.width = `${String(rect.width)}px`;
        indicator.style.transform = `translateX(${String(x)}px)`;
      }
      indicator.style.opacity = '1';
      if (!animate || wasHidden) {
        // Liga a transição só depois que a posição nova foi pintada.
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          frame = requestAnimationFrame(() => {
            indicator.setAttribute('data-ready', '');
          });
        });
      }
    };

    place(indicator.hasAttribute('data-ready'));

    if (typeof ResizeObserver === 'undefined') {
      return () => {
        cancelAnimationFrame(frame);
      };
    }
    const observer = new ResizeObserver(() => {
      place(false);
    });
    observer.observe(container);
    for (const child of container.children) observer.observe(child);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [containerRef, activeSelector, activeKey, mode]);

  return indicatorRef;
}
