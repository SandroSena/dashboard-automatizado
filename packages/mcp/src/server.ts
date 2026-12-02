import {
  createMcpHandler,
  McpServer,
  type AuthInfo,
  type McpHttpHandler,
} from '@modelcontextprotocol/server';
import type { McpContext } from './ports.js';
import { registerTools } from './tools.js';

export const SERVER_INFO = { name: 'financas', title: 'Finanças', version: '1.0.0' } as const;

const INSTRUCTIONS = [
  'Finanças: controle de gastos pessoal e do casal (pt-BR, BRL).',
  'Use add_transaction para lançar o que o usuário disser que gastou/recebeu; valores sempre em centavos inteiros e datas no fuso America/Sao_Paulo.',
  'Sem menção ao casal o lançamento é pessoal. O casal só tem despesas, divididas 50/50, com quem pagou (paid_by).',
  'Todo lançamento PESSOAL novo precisa do banco (Nubank, Itaú, Bradesco ou outro); se o usuário não disser, pergunte antes de lançar. Lançamentos do casal não têm banco.',
  'Se o contexto, o valor, a categoria ou a data forem ambíguos, pergunte antes de lançar. Depois de lançar, confirme ao usuário com o texto devolvido pela tool.',
  'Os dados pessoais de um membro nunca são visíveis ao outro; não tente buscar dados de outra pessoa.',
  'Recorrentes (add_recurring, update_recurring, cancel_recurring) são só para lançamentos de VALOR FIXO todo mês: despesas fixas (aluguel, Netflix), pessoais ou do casal, e receitas fixas SÓ PESSOAIS (ex.: salário fixo; o casal só tem despesas). Nunca para valores variáveis (luz, água, gás, salário variável, PJ ou freela): na dúvida, pergunte se o valor é sempre o mesmo. O tipo (despesa/receita) não muda depois de criado. Confirme antes de cancelar.',
  'create_category, rename_category e delete_category mexem só nas categorias pessoais de quem fala (as do casal, pela tela Categorias do app); confirme com o usuário antes de excluir.',
  'get_balance_status dá o saldo acumulado SÓ PESSOAL de quem fala no mês atual e no próximo (veio do anterior, receitas, gastos lançados, recorrentes, resultado do mês e fim do mês; nunca inclui o casal; depois do próximo mês não há previsão). O ponto de partida desse saldo (get_starting_balance, set_starting_balance, clear_starting_balance) também é só pessoal e vale para o fim do dia informado: pergunte a data e se a pessoa tinha ou devia o valor quando não estiver claro; confirme antes de remover.',
].join(' ');

/** Servidor MCP (uma instância por requisição — Streamable HTTP stateless). */
export function createMcpServer(ctx: McpContext): McpServer {
  const server = new McpServer(SERVER_INFO, {
    instructions: INSTRUCTIONS,
    maxToolInputElements: 200,
  });
  registerTools(server, ctx);
  return server;
}

/** Chave em `AuthInfo.extra` onde a API deixa o `McpContext` da requisição autenticada. */
export const MCP_CONTEXT_KEY = 'financasContext';

export function mcpContextFrom(authInfo: AuthInfo | undefined): McpContext {
  const ctx = authInfo?.extra?.[MCP_CONTEXT_KEY] as McpContext | undefined;
  if (!ctx) throw new Error('Requisição MCP sem contexto autenticado');
  return ctx;
}

/**
 * Handler web-standard (`fetch(Request) → Response`) para montar em `/mcp`. A autenticação é
 * feita ANTES (pela API): ela passa `{ authInfo }` com o `McpContext` em `extra`. Resposta
 * sempre JSON (sem SSE): compatível com funções serverless (Vercel). Clientes 2025 (o que o
 * claude.ai usa hoje) e 2026-07-28 são atendidos sem sessão.
 */
export function createMcpHttpHandler(
  options: { onError?: (error: Error) => void } = {},
): McpHttpHandler {
  return createMcpHandler(({ authInfo }) => createMcpServer(mcpContextFrom(authInfo)), {
    responseMode: 'json',
    maxRequestBodySize: 256 * 1024,
    ...(options.onError ? { onerror: options.onError } : {}),
  });
}
