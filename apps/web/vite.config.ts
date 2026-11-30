import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { bootThemeInlineScript } from './src/app/theme-boot.ts';

/** Injeta o script anti-flash (tema/destaque salvos) no <head>, antes do primeiro paint. */
function themeBootScript(): Plugin {
  return {
    name: 'financas:theme-boot',
    transformIndexHtml: () => [
      { tag: 'script', children: bootThemeInlineScript(), injectTo: 'head' },
    ],
  };
}

/**
 * Para onde o Vite repassa `/api` (padrão: a API de dev em :3000). As capturas isoladas
 * (`e2e/fase7.config.ts`) sobem uma API própria em outra porta e apontam para ela.
 */
const apiOrigin = process.env.FINANCAS_API_ORIGIN ?? 'http://localhost:3000';

export default defineConfig({
  plugins: [themeBootScript(), react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    // Mesma origem em dev e prod (ADR 0016): o front chama /api e o Vite repassa para a API.
    // `/mcp` e `/.well-known` também: o fluxo OAuth do conector do Claude roda local por aqui.
    proxy: {
      '/api': apiOrigin,
      '/mcp': apiOrigin,
      '/.well-known': apiOrigin,
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
    // Folga para máquinas carregadas: a 1ª visita a uma tela lazy importa o código dela dentro
    // da espera do teste (ver src/test/setup.ts).
    testTimeout: 30_000,
  },
});
