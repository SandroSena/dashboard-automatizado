/**
 * Script anti-flash (revisão de design da Fase 1, item 4).
 *
 * Roda **inline e síncrono** no `<head>` do `index.html`, antes do bundle: aplica o tema e o
 * destaque salvos para que o primeiro paint já saia certo. O Vite injeta o código desta função
 * no HTML (plugin `themeBootScript` em `vite.config.ts`, via `bootThemeInlineScript()`), então há
 * uma única fonte testada (`theme-boot.test.ts`).
 *
 * Restrições: a função precisa ser **autocontida** (sem imports nem referências externas —
 * ela é serializada com `Function#toString`). Por isso as chaves estão repetidas como literais;
 * o teste garante que batem com `UI_STORE_KEY` e `ACCENT_CSS_KEY` (e as cores do `theme-color`
 * com `THEME_COLOR`). Mudou este código → atualizar o hash do CSP no `vercel.json`
 * (`node scripts/check-csp.mjs --print`).
 * Se um dia houver CSP, liberar o script por hash.
 */
export function bootTheme(win: Window): void {
  try {
    const doc = win.document;
    const root = doc.documentElement;
    const raw = win.localStorage.getItem('financas:ui');
    const state = raw ? (JSON.parse(raw) as { state?: { theme?: unknown } }).state : undefined;
    const theme = state?.theme;
    if (theme === 'light' || theme === 'dark' || theme === 'system') {
      const dark =
        theme === 'dark' ||
        (theme === 'system' && win.matchMedia('(prefers-color-scheme: dark)').matches);
      root.setAttribute('data-theme', dark ? 'dark' : 'light');
      root.setAttribute('data-theme-preference', theme);
      // Barra do navegador no celular acompanha o tema escolhido (mesma regra do
      // `applyThemeColor`): Claro/Escuro fixos pintam as duas metas com a cor do tema.
      if (theme !== 'system') {
        const color = dark ? '#0b0f18' : '#f8f5ef';
        doc.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
          meta.setAttribute('content', color);
        });
      }
    }
    const css = win.localStorage.getItem('financas:accent-css');
    if (css && !doc.getElementById('accent')) {
      const style = doc.createElement('style');
      style.id = 'accent';
      style.textContent = css;
      doc.head.appendChild(style);
    }
  } catch {
    // Storage bloqueado (modo privado) ou JSON inválido: segue o padrão do CSS.
  }
}

/** Código pronto para `<script>` inline. */
export function bootThemeInlineScript(): string {
  return `(${bootTheme.toString()})(window);`;
}
