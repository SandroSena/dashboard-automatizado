import { defineConfig } from 'vitest/config';

/** Testes unitários: rodam sem Docker (domínio, casos de uso com fakes, HTTP sem banco). */
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'test/unit/**/*.test.ts'],
  },
});
