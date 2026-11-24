// Vercel Function (Node.js, Fluid compute) da API — ADR 0020.
//
// Os rewrites do vercel.json mandam /api/*, /mcp e /.well-known/* para esta função; o Fastify
// recebe o req.url original. O bundle importado abaixo é gerado no build pelo script
// `vercel-build` da raiz (`pnpm --filter @repo/api build:vercel`), que a Vercel executa antes
// de rastrear as dependências da função. Não edite a lógica aqui: ela fica em apps/api/src/vercel.ts.
export { default } from '../apps/api/dist/vercel/handler.mjs';
