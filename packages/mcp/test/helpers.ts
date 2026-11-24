import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createMcpHttpHandler, MCP_CONTEXT_KEY, type McpContext } from '../src/index.js';

export interface Connected {
  client: Client;
  close: () => Promise<void>;
}

/**
 * Cliente MCP real do SDK falando com o handler in-process (sem porta/socket): o mesmo
 * `createMcpHttpHandler` montado na API, com o `McpContext` em `authInfo.extra`.
 */
export async function connect(
  ctx: McpContext,
  mode: 'legacy' | 'auto' = 'legacy',
): Promise<Connected> {
  const handler = createMcpHttpHandler();
  const authInfo = {
    token: 'test',
    clientId: 'test',
    scopes: [],
    extra: { [MCP_CONTEXT_KEY]: ctx },
  };
  const transport = new StreamableHTTPClientTransport(new URL('http://test.local/mcp'), {
    fetch: (url, init) => handler.fetch(new Request(url, init), { authInfo }),
  });
  const client = new Client(
    { name: 'teste', version: '1.0.0' },
    mode === 'auto' ? { versionNegotiation: { mode: 'auto' } } : {},
  );
  await client.connect(transport);
  return {
    client,
    close: async () => {
      await client.close();
      await handler.close();
    },
  };
}

export function textOf(result: { content?: unknown }): string {
  const content = (result.content ?? []) as { type: string; text?: string }[];
  return content
    .filter((c) => c.type === 'text')
    .map((c) => c.text ?? '')
    .join('\n');
}
