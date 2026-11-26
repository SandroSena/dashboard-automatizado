import { useLayoutEffect, useState, type RefObject } from 'react';

/**
 * Largura do elemento em px (ResizeObserver), para gráficos em SVG desenhados na escala real —
 * o texto fica no tamanho do token em qualquer largura (um `viewBox` esticado encolheria as
 * letras no celular). Sem ResizeObserver (jsdom), usa `fallback`.
 */
export function useElementWidth(ref: RefObject<HTMLElement | null>, fallback: number): number {
  const [width, setWidth] = useState(fallback);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = (w: number) => {
      if (w > 0) setWidth(Math.round(w));
    };
    measure(el.getBoundingClientRect().width);
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) measure(entry.contentRect.width);
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
    };
  }, [ref]);
  return width;
}
