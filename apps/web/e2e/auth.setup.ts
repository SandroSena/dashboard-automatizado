import { existsSync } from 'node:fs';
import { expect, test as setup } from '@playwright/test';

/**
 * Entra uma vez com cada pessoa do seed e guarda a sessão. O login tem rate limit (5 / 15 min),
 * então uma sessão salva que ainda vale é reaproveitada.
 */
for (const user of ['sandro', 'laura'] as const) {
  setup(`entrar como ${user}`, async ({ page, playwright }) => {
    const file = `e2e/.auth/${user}.json`;
    if (existsSync(file)) {
      const api = await playwright.request.newContext({
        baseURL: 'http://localhost:5173',
        storageState: file,
      });
      const me = await api.get('/api/me');
      await api.dispose();
      if (me.ok()) return;
    }
    await page.goto('/entrar');
    await page.getByLabel('E-mail').fill(`${user}@exemplo.com`);
    await page.getByLabel('Senha', { exact: true }).fill('senha-dev-financas');
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      /(Bom dia|Boa tarde|Boa noite), /,
    );
    await page.context().storageState({ path: file });
  });
}

/**
 * Isolamento: apaga o que uma rodada anterior interrompida possa ter deixado (lançamentos
 * "E2E …", acertos com observação "E2E …", conexões "Claude E2E" e recorrentes "E2E …", que são
 * cancelados), pela própria API.
 */
setup('limpar dados de rodadas anteriores', async ({ playwright }) => {
  const api = await playwright.request.newContext({
    baseURL: 'http://localhost:5173',
    storageState: 'e2e/.auth/sandro.json',
    extraHTTPHeaders: { origin: 'http://localhost:5173' },
  });
  const list = await api.get('/api/transactions?context=all&q=E2E&limit=100');
  expect(list.ok()).toBeTruthy();
  const { items } = (await list.json()) as { items: { id: string; description: string }[] };
  for (const t of items.filter((x) => x.description.startsWith('E2E'))) {
    await api.delete(`/api/transactions/${t.id}?scope=this`);
  }
  // Recorrentes "E2E …" que ficaram ativos (não se apagam: cancelar é o fim deles).
  const recurring = await api.get('/api/recurring?context=all&status=active');
  if (recurring.ok()) {
    const { items: recs } = (await recurring.json()) as {
      items: { id: string; description: string }[];
    };
    for (const r of recs.filter((x) => x.description.startsWith('E2E'))) {
      await api.post(`/api/recurring/${r.id}/cancel`);
    }
  }
  const me = (await (await api.get('/api/me')).json()) as { households: { id: string }[] };
  for (const h of me.households) {
    const res = await api.get(`/api/households/${h.id}/settlements`);
    const { items: settlements } = (await res.json()) as {
      items: { id: string; note: string | null }[];
    };
    for (const s of settlements.filter((x) => x.note?.startsWith('E2E'))) {
      await api.delete(`/api/households/${h.id}/settlements/${s.id}`);
    }
  }
  const conns = await api.get('/api/oauth/connections');
  if (conns.ok()) {
    const { items: list2 } = (await conns.json()) as {
      items: { id: string; clientName: string | null }[];
    };
    for (const c of list2.filter((x) => x.clientName?.startsWith('Claude E2E'))) {
      await api.delete(`/api/oauth/connections/${c.id}`);
    }
  }
  await api.dispose();
});
