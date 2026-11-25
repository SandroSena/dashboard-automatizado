// Vercel Function privada da limpeza diária de dados vencidos — ADR 0023.
//
// Só o agendador da Vercel a invoca: `vercel.json` declara o gatilho `schedule/v1beta` nesta
// função e o agendamento `cleanup-expired` (`"function": "api/cleanup"`). Não há rewrite para
// ela. O bundle importado abaixo é gerado no build (`pnpm vercel-build`, o mesmo de
// api/index.mjs). Não edite a lógica aqui: ela fica em apps/api/src/vercel-cleanup.ts.
export { POST } from '../apps/api/dist/vercel/cleanup.mjs';
