import { createHash, randomBytes } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { SANDRO } from './helpers';

test.use({ storageState: SANDRO });

const CALLBACK = 'http://localhost:9999/callback';
const b64url = (buf: Buffer) => buf.toString('base64url');

test('OAuth do Claude: authorize → /autorizar → Permitir (só leitura) → volta com código → Conexões', async ({
  page,
  playwright,
}) => {
  // Cliente registrado dinamicamente (como o claude.ai faz: servidor a servidor, sem cookie).
  // A API hoje exige `Origin` também aqui (ver pendência no relatório da Fase 3).
  const request = await playwright.request.newContext({
    baseURL: 'http://localhost:5173',
    extraHTTPHeaders: { origin: 'http://localhost:5173' },
    storageState: { cookies: [], origins: [] },
  });
  const reg = await request.post('/api/auth/oauth2/register', {
    data: {
      client_name: 'Claude E2E',
      redirect_uris: [CALLBACK],
      token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
    },
  });
  expect(reg.ok(), `${String(reg.status())} ${await reg.text()}`).toBeTruthy();
  const { client_id: clientId } = (await reg.json()) as { client_id: string };
  await request.dispose();

  const verifier = b64url(randomBytes(32));
  const challenge = b64url(createHash('sha256').update(verifier).digest());
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: CALLBACK,
    scope: 'mcp:read mcp:write offline_access',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state: 'estado-e2e',
    resource: 'http://localhost:5173/mcp',
  });

  // O callback do "Claude" não existe: interceptamos a navegação final.
  let callbackUrl = '';
  await page.route(`${CALLBACK}**`, async (route) => {
    callbackUrl = route.request().url();
    await route.fulfill({ status: 200, contentType: 'text/plain', body: 'ok' });
  });

  await page.goto(`/api/auth/oauth2/authorize?${params.toString()}`);
  await expect(page).toHaveURL(/\/autorizar\?pedido=/);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Conectar Claude E2E ao Finanças' }),
  ).toBeVisible();
  await expect(page.getByRole('main')).toContainText('Claude E2E');
  await expect(page.getByRole('main')).toContainText('A resposta será enviada para localhost:9999');

  // Programa local: a escrita começa desmarcada (só consultar).
  await expect(
    page.getByRole('checkbox', { name: /Permitir também lançar e alterar/ }),
  ).not.toBeChecked();
  await page.getByRole('button', { name: 'Permitir' }).click();
  await expect.poll(() => callbackUrl).toContain('code=');
  expect(callbackUrl).toContain('state=estado-e2e');

  // A conexão aparece em Preferências → Claude, só leitura; desconectar limpa.
  await page.goto('/preferencias/claude');
  const region = page.getByRole('region', { name: 'Conexões do Claude' });
  const row = region.getByRole('listitem').filter({ hasText: 'Claude E2E' });
  await expect(row).toContainText('Só consultar');
  await row.getByRole('button', { name: /^Desconectar/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Desconectar' }).click();
  await expect(row).toBeHidden();
});
